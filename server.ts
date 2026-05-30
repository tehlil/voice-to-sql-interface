import dotenv from 'dotenv';
dotenv.config();

import express, { Request, Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { OpenAI } from 'openai';
import { initDb, queryAll, getSchemaMetadata, DatabaseSchema, DbConfig } from './database';

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS
app.use(cors());
app.use(express.json());

// Set up audio upload storage
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.webm';
    cb(null, `audio-${Date.now()}${ext}`);
  }
});
const upload = multer({ storage });

// Helper to get OpenAI client
function getOpenAIClient(req: Request): OpenAI {
  const apiKey = (req.headers['x-api-key'] as string) || process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === 'your_openai_api_key_here') {
    throw new Error('API_KEY_MISSING');
  }
  return new OpenAI({ apiKey });
}

// Helper to extract database connection config from headers
function getDbConfig(req: Request): DbConfig | undefined {
  const dialect = req.headers['x-db-dialect'] as DbConfig['dialect'];
  if (!dialect) return undefined;

  return {
    dialect,
    connectionString: (req.headers['x-db-connection-string'] as string) || undefined,
    host: (req.headers['x-db-host'] as string) || undefined,
    port: req.headers['x-db-port'] ? parseInt(req.headers['x-db-port'] as string, 10) : undefined,
    user: (req.headers['x-db-user'] as string) || undefined,
    password: (req.headers['x-db-password'] as string) || undefined,
    database: (req.headers['x-db-database'] as string) || undefined
  };
}

// Format schema for the GPT-4 System Prompt
function formatSchemaForPrompt(schema: DatabaseSchema): string {
  let text = '';
  for (const table in schema) {
    text += `Table: "${table}"\n`;
    text += 'Columns:\n';
    schema[table].columns.forEach(col => {
      let colText = `  - ${col.name} (${col.type})`;
      if (col.isPrimaryKey) colText += ' PRIMARY KEY';
      if (col.notNull) colText += ' NOT NULL';
      text += colText + '\n';
    });
    if (schema[table].foreignKeys && schema[table].foreignKeys.length > 0) {
      text += 'Foreign Keys:\n';
      schema[table].foreignKeys.forEach(fk => {
        text += `  - "${fk.fromColumn}" REFERENCES "${fk.toTable}"("${fk.toColumn}")\n`;
      });
    }
    text += '\n';
  }
  return text;
}

// 1. Fetch DB Schema metadata
app.get('/api/schema', async (req: Request, res: Response) => {
  try {
    const dbConfig = getDbConfig(req);
    const schema = await getSchemaMetadata(dbConfig);
    res.json({ success: true, schema });
  } catch (error: any) {
    console.error('Error fetching schema metadata:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. Reset and seed database (Default SQLite sandbox only)
app.post('/api/reset-db', async (req: Request, res: Response) => {
  try {
    await initDb(true);
    const schema = await getSchemaMetadata();
    res.json({ success: true, message: 'Database reset and re-seeded successfully.', schema });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. Audio transcription endpoint (Whisper)
app.post('/api/transcribe', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No audio file uploaded.' });
    }

    const openai = getOpenAIClient(req);
    const filePath = req.file.path;

    console.log(`Transcribing audio file: ${filePath}`);
    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(filePath),
      model: 'whisper-1',
    });

    // Delete temporary uploaded file
    fs.unlinkSync(filePath);

    res.json({ success: true, text: transcription.text });
  } catch (error: any) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    console.error('Transcription error:', error);
    if (error.message === 'API_KEY_MISSING') {
      res.status(401).json({ success: false, code: 'API_KEY_MISSING', error: 'OpenAI API Key is missing. Please set it in Settings.' });
    } else {
      res.status(500).json({ success: false, error: error.message });
    }
  }
});

// 4. Query text-to-SQL execution endpoint (GPT-4 + DB run)
app.post('/api/query', async (req: Request, res: Response) => {
  const { prompt } = req.body;
  if (!prompt) {
    return res.status(400).json({ success: false, error: 'Query prompt is required.' });
  }

  try {
    const openai = getOpenAIClient(req);
    const dbConfig = getDbConfig(req);
    const dialect = dbConfig?.dialect || 'sqlite';
    const schema = await getSchemaMetadata(dbConfig);
    const formattedSchema = formatSchemaForPrompt(schema);

    const dialectName = dialect === 'sqlite' ? 'SQLite' : dialect === 'postgres' ? 'PostgreSQL' : 'MySQL';

    const systemPrompt = `You are a world-class SQL developer and database analyst.
You translate natural language queries into valid, optimized, secure ${dialectName} queries.
You must return your response as a strict JSON object with NO markdown formatting, no code blocks (do not wrap in \`\`\`json), and no text outside the JSON structure.

The JSON schema must contain exactly:
{
  "sql": "The raw ${dialectName} SELECT query (no markdown code blocks, do not wrap in backticks or code fences, write a single line or newline-separated SQL)",
  "explanation": "A friendly 1-2 sentence explanation in plain English of what the query does and what columns it selects.",
  "complexity": "Easy, Medium, or Hard"
}

${dialectName} Database Schema:
${formattedSchema}

CRITICAL INSTRUCTIONS:
1. Return ONLY the JSON object. Do not include markdown code fences or any text prefix/suffix.
2. Select only columns that exist. Do not invent columns.
3. Use case-insensitive matches where appropriate (e.g. using ILIKE for PostgreSQL or LOWER/LIKE for MySQL).
4. Use standard JOIN operations with explicit ON conditions.
5. If the request cannot be translated to SQL, return:
   {"error": "I couldn't translate that to SQL. Reason: [Why, e.g. column or table doesn't exist]"}
6. Remember this is ${dialectName}! Adapt syntax accordingly (e.g. avoid SQLite-specific date functions like strftime in Postgres/MySQL, use appropriate dialect-specific syntax).`;

    console.log(`Generating ${dialectName} SQL for prompt: "${prompt}"`);
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      ],
      response_format: { type: "json_object" }
    });

    const resultText = completion.choices[0].message.content?.trim() || '{}';
    console.log('GPT-4 Response:', resultText);
    
    let parsedResult: any;
    try {
      parsedResult = JSON.parse(resultText);
    } catch (e) {
      throw new Error(`Failed to parse GPT-4 response as JSON: ${resultText}`);
    }

    if (parsedResult.error) {
      return res.json({ success: false, error: parsedResult.error });
    }

    let sql: string = parsedResult.sql;
    let explanation: string = parsedResult.explanation;
    let complexity: string = parsedResult.complexity;

    // Execute generated SQL on the database
    let rows: any[];
    let healed = false;
    try {
      rows = await queryAll(sql, [], dbConfig);
    } catch (dbError: any) {
      console.warn(`Initial SQL failed: "${sql}". Error: ${dbError.message}. Starting self-healing...`);
      try {
        const healingPrompt = `The query you generated failed with a ${dialectName} error.
Original natural language prompt: "${prompt}"
Generated SQL:
${sql}

Database Error message:
${dbError.message}

Please repair the SQL. Return the identical JSON structure with "sql", "explanation", "complexity" containing the corrected SQL query. Remember: only return raw JSON, no markdown fences.`;

        const healingCompletion = await openai.chat.completions.create({
          model: 'gpt-4o',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: healingPrompt }
          ],
          response_format: { type: "json_object" }
        });

        const healedResultText = healingCompletion.choices[0].message.content?.trim() || '{}';
        console.log('GPT-4 Healed Response:', healedResultText);
        const healedResult = JSON.parse(healedResultText);
        
        if (healedResult.error) {
          throw new Error(healedResult.error);
        }

        sql = healedResult.sql;
        explanation = healedResult.explanation;
        complexity = healedResult.complexity;
        
        rows = await queryAll(sql, [], dbConfig);
        healed = true;
        console.log('Self-healing succeeded!');
      } catch (healingError: any) {
        console.error('Self-healing failed:', healingError.message);
        return res.json({
          success: false,
          sql: parsedResult.sql,
          explanation: `Failed SQL query: ${parsedResult.explanation}`,
          error: `Database Error: ${dbError.message}. Healing also failed: ${healingError.message}`
        });
      }
    }

    const columns = rows && rows.length > 0 ? Object.keys(rows[0]) : [];

    res.json({
      success: true,
      sql,
      explanation,
      complexity,
      rows,
      columns,
      healed
    });

  } catch (error: any) {
    console.error('Query processing error:', error);
    if (error.message === 'API_KEY_MISSING') {
      res.status(401).json({ success: false, code: 'API_KEY_MISSING', error: 'OpenAI API Key is missing. Please set it in Settings.' });
    } else {
      res.status(500).json({ success: false, error: error.message });
    }
  }
});

// 5. Execute raw SQL query directly
app.post('/api/run-sql', async (req: Request, res: Response) => {
  const { sql } = req.body;
  if (!sql) {
    return res.status(400).json({ success: false, error: 'SQL query string is required.' });
  }

  const sqlTrimmed = sql.trim().toLowerCase();
  const isReadOnly = sqlTrimmed.startsWith('select') || 
                     sqlTrimmed.startsWith('with') || 
                     sqlTrimmed.startsWith('pragma') || 
                     sqlTrimmed.startsWith('show') || 
                     sqlTrimmed.startsWith('explain') || 
                     sqlTrimmed.startsWith('describe');
  
  const forbiddenKeywords = ['insert ', 'update ', 'delete ', 'drop ', 'alter ', 'truncate ', 'replace ', 'create '];
  const hasForbidden = forbiddenKeywords.some(keyword => sqlTrimmed.includes(keyword));

  if (!isReadOnly || hasForbidden) {
    return res.status(403).json({ 
      success: false, 
      error: 'Security Restriction: Only read-only queries (SELECT, WITH, PRAGMA) are allowed. Destructive statements (DROP, DELETE, ALTER, etc.) are blocked.' 
    });
  }

  try {
    const dbConfig = getDbConfig(req);
    const rows = await queryAll(sql, [], dbConfig);
    const columns = rows && rows.length > 0 ? Object.keys(rows[0]) : [];
    res.json({ success: true, rows, columns });
  } catch (error: any) {
    res.status(400).json({ success: false, error: `Database Error: ${error.message}` });
  }
});

// Serve frontend build static files in production
const clientBuildPath = path.join(__dirname, 'client', 'dist');
if (fs.existsSync(clientBuildPath)) {
  app.use(express.static(clientBuildPath));
  app.get('*', (req: Request, res: Response) => {
    res.sendFile(path.join(clientBuildPath, 'index.html'));
  });
}

// Start Server and initialize database
async function startServer() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
}

startServer();
