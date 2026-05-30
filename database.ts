import sqlite3 from 'sqlite3';
import path from 'path';
import { Client as PgClient } from 'pg';
import mysql from 'mysql2/promise';

const verboseSqlite = sqlite3.verbose();
const defaultDbPath = path.join(__dirname, 'retail.db');

export interface ColumnMetadata {
  name: string;
  type: string;
  notNull: boolean;
  isPrimaryKey: boolean;
  defaultValue: string | null;
}

export interface ForeignKeyMetadata {
  fromColumn: string;
  toTable: string;
  toColumn: string;
}

export interface TableMetadata {
  columns: ColumnMetadata[];
  foreignKeys: ForeignKeyMetadata[];
}

export type DatabaseSchema = Record<string, TableMetadata>;

export interface DbConfig {
  dialect: 'sqlite' | 'postgres' | 'mysql';
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
}

// Default SQLite connection for Sandbox
export const defaultDb = new verboseSqlite.Database(defaultDbPath, (err) => {
  if (err) {
    console.error('Error opening default SQLite database:', err.message);
  } else {
    console.log('Connected to default SQLite database (Sandbox).');
  }
});

// Helper to check and parse port
function getPortNumber(port: any, defaultPort: number): number {
  if (!port) return defaultPort;
  const num = parseInt(String(port), 10);
  return isNaN(num) ? defaultPort : num;
}

// Dynamic runner for SELECT queries
export async function queryAll(sql: string, params: any[] = [], config?: DbConfig): Promise<any[]> {
  const dialect = config?.dialect || 'sqlite';

  if (dialect === 'sqlite') {
    // Check if custom path is provided
    const sqlitePath = config?.connectionString || defaultDbPath;
    if (sqlitePath === defaultDbPath) {
      return new Promise((resolve, reject) => {
        defaultDb.all(sql, params, (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      });
    } else {
      // Connect to custom SQLite database
      return new Promise((resolve, reject) => {
        const customDb = new verboseSqlite.Database(sqlitePath, (err) => {
          if (err) {
            reject(err);
            return;
          }
          customDb.all(sql, params, (runErr, rows) => {
            customDb.close();
            if (runErr) reject(runErr);
            else resolve(rows);
          });
        });
      });
    }
  }

  if (dialect === 'postgres') {
    const pgConfig: any = config?.connectionString
      ? { connectionString: config.connectionString }
      : {
          host: config?.host,
          port: getPortNumber(config?.port, 5432),
          user: config?.user,
          password: config?.password,
          database: config?.database,
        };
    
    // Enable SSL fallback for hosted/remote databases
    const isLocalhost = config?.host && (config.host.includes('localhost') || config.host.includes('127.0.0.1'));
    const isRemote = config?.host && !isLocalhost;
    const hasSslConnectionString = config?.connectionString && 
      (config.connectionString.includes('neon.tech') || 
       config.connectionString.includes('supabase.co') || 
       config.connectionString.includes('sslmode=') ||
       config.connectionString.includes('ssl=true'));

    if (hasSslConnectionString || isRemote || (config?.host && (config.host.includes('neon.tech') || config.host.includes('supabase.co')))) {
      pgConfig.ssl = { rejectUnauthorized: false };
    }

    const client = new PgClient(pgConfig);
    await client.connect();
    try {
      const res = await client.query(sql, params);
      return res.rows;
    } finally {
      await client.end();
    }
  }

  if (dialect === 'mysql') {
    const mySqlConfig: any = config?.connectionString
      ? { uri: config.connectionString }
      : {
          host: config?.host,
          port: getPortNumber(config?.port, 3306),
          user: config?.user,
          password: config?.password,
          database: config?.database,
        };

    const connection = await mysql.createConnection(mySqlConfig);
    try {
      const [rows] = await connection.execute(sql, params);
      return rows as any[];
    } finally {
      await connection.end();
    }
  }

  throw new Error(`Unsupported database dialect: ${dialect}`);
}

// Helper to run SQLite commands (used for default SQLite setup)
export function runCommand(sql: string, params: any[] = []): Promise<{ lastID: number; changes: number }> {
  return new Promise((resolve, reject) => {
    defaultDb.run(sql, params, function (this: any, err) {
      if (err) {
        reject(err);
      } else {
        resolve({ lastID: this.lastID, changes: this.changes });
      }
    });
  });
}

// Seeder function specifically for SQLite default sandbox
export async function initDb(force: boolean = false): Promise<void> {
  if (!force) {
    try {
      const tables = await queryAll("SELECT name FROM sqlite_master WHERE type='table' AND name='products';");
      if (tables.length > 0) {
        console.log('Database already initialized. Skipping seed.');
        return;
      }
    } catch (e) {
      console.log('Checking tables failed, initializing...');
    }
  }

  console.log('Initializing SQLite sandbox database tables...');

  await runCommand('DROP TABLE IF EXISTS reviews;');
  await runCommand('DROP TABLE IF EXISTS order_items;');
  await runCommand('DROP TABLE IF EXISTS orders;');
  await runCommand('DROP TABLE IF EXISTS products;');
  await runCommand('DROP TABLE IF EXISTS customers;');

  await runCommand(`
    CREATE TABLE customers (
      customer_id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      city TEXT,
      country TEXT,
      phone TEXT,
      created_at TEXT DEFAULT (datetime('now', '-30 days'))
    );
  `);

  await runCommand(`
    CREATE TABLE products (
      product_id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_name TEXT NOT NULL,
      category TEXT,
      price REAL NOT NULL,
      stock_quantity INTEGER DEFAULT 0
    );
  `);

  await runCommand(`
    CREATE TABLE orders (
      order_id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER,
      order_date TEXT NOT NULL,
      total_amount REAL NOT NULL,
      status TEXT DEFAULT 'Pending',
      FOREIGN KEY (customer_id) REFERENCES customers (customer_id)
    );
  `);

  await runCommand(`
    CREATE TABLE order_items (
      order_item_id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER,
      product_id INTEGER,
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders (order_id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products (product_id)
    );
  `);

  await runCommand(`
    CREATE TABLE reviews (
      review_id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER,
      customer_id INTEGER,
      rating INTEGER CHECK(rating >= 1 AND rating <= 5),
      comment TEXT,
      review_date TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products (product_id),
      FOREIGN KEY (customer_id) REFERENCES customers (customer_id)
    );
  `);

  console.log('Tables created. Seeding data...');

  const customers = [
    ['John', 'Doe', 'john.doe@example.com', 'New York', 'USA', '+1-555-0199', "2026-01-15 10:30:00"],
    ['Jane', 'Smith', 'jane.smith@example.com', 'London', 'UK', '+44-20-7946-0192', "2026-01-20 14:15:00"],
    ['Raj', 'Patel', 'raj.patel@example.com', 'Mumbai', 'India', '+91-22-5555-0143', "2026-02-05 09:00:00"],
    ['Alice', 'Johnson', 'alice.j@example.com', 'Toronto', 'Canada', '+1-416-555-0122', "2026-02-12 16:45:00"],
    ['Hans', 'Müller', 'hans.mueller@example.com', 'Berlin', 'Germany', '+49-30-5555-0188', "2026-02-28 11:20:00"],
    ['Sarah', 'Connor', 'sarah.c@example.com', 'Los Angeles', 'USA', '+1-213-555-0177', "2026-03-01 08:30:00"],
    ['Yuki', 'Tanaka', 'yuki.t@example.com', 'Tokyo', 'Japan', '+81-3-5555-0111', "2026-03-05 13:10:00"],
    ['Emma', 'Watson', 'emma.w@example.com', 'Oxford', 'UK', '+44-1865-555123', "2026-03-10 17:00:00"],
    ['Carlos', 'Santana', 'carlos.s@example.com', 'Madrid', 'Spain', '+34-91-555-0144', "2026-03-18 12:40:00"],
    ['Liam', 'Neeson', 'liam.n@example.com', 'Dublin', 'Ireland', '+353-1-555-0155', "2026-03-25 15:30:00"],
    ['Chloe', 'Dupont', 'chloe.d@example.com', 'Paris', 'France', '+33-1-5555-0166', "2026-04-02 10:15:00"],
    ['David', 'Warner', 'david.w@example.com', 'Sydney', 'Australia', '+61-2-5555-0177', "2026-04-10 14:50:00"],
    ['Fatima', 'Al-Sayed', 'fatima.a@example.com', 'Cairo', 'Egypt', '+20-2-5555-0122', "2026-04-15 11:00:00"],
    ['Sofia', 'Vergara', 'sofia.v@example.com', 'Bogota', 'Colombia', '+57-1-555-0133', "2026-04-20 09:30:00"],
    ['Michael', 'Jordan', 'michael.j@example.com', 'Chicago', 'USA', '+1-312-555-0233', "2026-04-28 16:00:00"]
  ];

  for (const c of customers) {
    await runCommand(
      'INSERT INTO customers (first_name, last_name, email, city, country, phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      c
    );
  }

  const products = [
    ['iPhone 15 Pro', 'Electronics', 999.99, 45],
    ['Sony WH-1000XM5 Headphones', 'Electronics', 399.99, 30],
    ['Dell XPS 13 Laptop', 'Electronics', 1299.99, 15],
    ['iPad Air', 'Electronics', 599.99, 25],
    ['Apple Watch Series 9', 'Electronics', 399.99, 5],
    ['Classic Denim Jacket', 'Clothing', 79.99, 60],
    ['Merino Wool Sweater', 'Clothing', 119.99, 40],
    ['Running Shorts', 'Clothing', 29.99, 100],
    ['Leather Chelsea Boots', 'Clothing', 189.99, 20],
    ['Instant Pot Duo 7-in-1', 'Home & Kitchen', 89.99, 50],
    ['Nespresso Vertuo Coffee Maker', 'Home & Kitchen', 199.99, 18],
    ['Robot Vacuum Cleaner', 'Home & Kitchen', 249.99, 12],
    ['Chef Knife (8 inch)', 'Home & Kitchen', 49.99, 35],
    ['Atomic Habits', 'Books', 16.99, 120],
    ['Dune (Deluxe Edition)', 'Books', 24.99, 75],
    ['The Silent Patient', 'Books', 14.99, 90],
    ['Hydro Flask Water Bottle', 'Sports & Outdoors', 44.99, 150],
    ['Yoga Mat (Eco-Friendly)', 'Sports & Outdoors', 35.00, 80],
    ['Camp Backpack 45L', 'Sports & Outdoors', 110.00, 8],
    ['Adjustable Dumbbells Set', 'Sports & Outdoors', 299.99, 14]
  ];

  for (const p of products) {
    await runCommand(
      'INSERT INTO products (product_name, category, price, stock_quantity) VALUES (?, ?, ?, ?)',
      p
    );
  }

  const orders = [
    { customer_id: 1, date: '2026-04-01 10:30:00', status: 'Shipped', items: [[1, 1], [5, 1]] },
    { customer_id: 1, date: '2026-05-10 15:45:00', status: 'Delivered', items: [[14, 2]] },
    { customer_id: 2, date: '2026-04-05 11:20:00', status: 'Delivered', items: [[2, 1], [6, 1]] },
    { customer_id: 2, date: '2026-05-18 09:15:00', status: 'Processing', items: [[17, 1], [18, 1]] },
    { customer_id: 3, date: '2026-04-12 14:00:00', status: 'Delivered', items: [[3, 1]] },
    { customer_id: 3, date: '2026-05-02 18:30:00', status: 'Shipped', items: [[10, 1], [13, 2]] },
    { customer_id: 4, date: '2026-04-15 16:10:00', status: 'Delivered', items: [[4, 1], [14, 1], [15, 1]] },
    { customer_id: 5, date: '2026-04-20 10:00:00', status: 'Delivered', items: [[7, 2], [9, 1]] },
    { customer_id: 6, date: '2026-04-22 13:40:00', status: 'Shipped', items: [[19, 1], [17, 2]] },
    { customer_id: 7, date: '2026-04-25 12:00:00', status: 'Delivered', items: [[11, 1], [12, 1]] },
    { customer_id: 8, date: '2026-05-01 10:15:00', status: 'Delivered', items: [[14, 1], [15, 1], [16, 1]] },
    { customer_id: 9, date: '2026-05-03 14:30:00', status: 'Shipped', items: [[8, 3], [6, 1]] },
    { customer_id: 10, date: '2026-05-05 16:50:00', status: 'Delivered', items: [[20, 1], [18, 1]] },
    { customer_id: 11, date: '2026-05-08 11:15:00', status: 'Processing', items: [[2, 1], [4, 1]] },
    { customer_id: 12, date: '2026-05-11 15:00:00', status: 'Delivered', items: [[3, 1], [13, 1]] },
    { customer_id: 13, date: '2026-05-14 09:45:00', status: 'Pending', items: [[10, 1], [11, 1]] },
    { customer_id: 14, date: '2026-05-16 13:20:00', status: 'Delivered', items: [[6, 2], [7, 1], [8, 1]] },
    { customer_id: 15, date: '2026-05-20 17:00:00', status: 'Processing', items: [[20, 1], [17, 2], [8, 2]] }
  ];

  for (const o of orders) {
    let total = 0;
    const itemRecords = [];
    for (const [prodId, qty] of o.items) {
      const prodInfo = products[prodId - 1];
      const price = prodInfo[2] as number;
      total += price * qty;
      itemRecords.push({
        product_id: prodId,
        quantity: qty,
        unit_price: price
      });
    }

    total = Math.round(total * 100) / 100;

    const orderRes = await runCommand(
      'INSERT INTO orders (customer_id, order_date, total_amount, status) VALUES (?, ?, ?, ?)',
      [o.customer_id, o.date, total, o.status]
    );
    const orderId = orderRes.lastID;

    for (const item of itemRecords) {
      await runCommand(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [orderId, item.product_id, item.quantity, item.unit_price]
      );
    }
  }

  const reviews = [
    [1, 1, 5, 'Absolutely love the iPhone 15 Pro! The camera is unreal.', '2026-04-10 12:00:00'],
    [2, 2, 4, 'Great noise cancellation, but the headband hurts slightly after long hours.', '2026-04-12 15:30:00'],
    [3, 3, 5, 'Super lightweight and blazing fast. Perfect laptop for developers.', '2026-04-20 10:15:00'],
    [5, 1, 3, 'Battery life is a bit disappointing on the Apple Watch.', '2026-04-05 09:20:00'],
    [6, 2, 5, 'Highly durable and fits perfectly. Great classic look!', '2026-04-18 16:45:00'],
    [10, 3, 4, 'Takes a bit of practice to use, but pressure cooking is a game changer.', '2026-05-05 11:30:00'],
    [11, 7, 5, 'The coffee is rich and delicious. Makes mornings so easy!', '2026-05-02 08:00:00'],
    [12, 7, 4, 'Cleans very well, occasionally gets stuck on rugs, but overall great.', '2026-05-04 14:00:00'],
    [14, 8, 5, 'Life-changing book. Simple, practical advice that actually works.', '2026-05-03 10:00:00'],
    [15, 8, 4, 'Excellent edition! Gorgeous hardback copy.', '2026-05-06 17:30:00'],
    [17, 6, 5, 'Keeps drinks ice cold for 24+ hours. Worth every penny.', '2026-05-04 11:20:00'],
    [18, 6, 4, 'Nice grip and length, has a bit of initial smell but it fades.', '2026-05-20 12:15:00'],
    [19, 6, 5, 'Extremely durable. Used it on a 3-day trek and it held up beautifully.', '2026-05-01 19:00:00'],
    [20, 10, 5, 'Saves so much space! Easy to adjust weights during a workout.', '2026-05-12 15:00:00']
  ];

  for (const r of reviews) {
    await runCommand(
      'INSERT INTO reviews (product_id, customer_id, rating, comment, review_date) VALUES (?, ?, ?, ?, ?)',
      r
    );
  }

  console.log('Database successfully seeded!');
}

// Dynamic schema parser for display and system prompts
export async function getSchemaMetadata(config?: DbConfig): Promise<DatabaseSchema> {
  const dialect = config?.dialect || 'sqlite';
  const schema: DatabaseSchema = {};

  if (dialect === 'sqlite') {
    const sqlitePath = config?.connectionString || defaultDbPath;
    const isCustom = sqlitePath !== defaultDbPath;
    
    // Open connection once if custom database, or reuse defaultDb
    const db = isCustom 
      ? new verboseSqlite.Database(sqlitePath) 
      : defaultDb;

    const queryDb = (sql: string, params: any[] = []): Promise<any[]> => {
      return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      });
    };

    try {
      const tables = await queryDb(`
        SELECT name 
        FROM sqlite_master 
        WHERE type='table' AND name NOT LIKE 'sqlite_%';
      `);

      for (const table of tables) {
        const tableName = table.name as string;
        schema[tableName] = {
          columns: [],
          foreignKeys: []
        };

        const colsInfo = await queryDb(`PRAGMA table_info("${tableName}");`);
        for (const col of colsInfo) {
          schema[tableName].columns.push({
            name: col.name as string,
            type: col.type as string,
            notNull: col.notnull === 1,
            isPrimaryKey: col.pk === 1,
            defaultValue: col.dflt_value as string | null
          });
        }

        const fkInfo = await queryDb(`PRAGMA foreign_key_list("${tableName}");`);
        for (const fk of fkInfo) {
          schema[tableName].foreignKeys.push({
            fromColumn: fk.from as string,
            toTable: fk.table as string,
            toColumn: fk.to as string
          });
        }
      }
    } finally {
      // Close custom SQLite database if opened
      if (isCustom) {
        db.close();
      }
    }
    return schema;
  }

  if (dialect === 'postgres') {
    // 1. Get all tables
    const tables = await queryAll(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
    `, [], config);

    for (const table of tables) {
      const tableName = table.table_name as string;
      schema[tableName] = {
        columns: [],
        foreignKeys: []
      };
    }

    // 2. Get all columns in public schema
    const cols = await queryAll(`
      SELECT 
        c.table_name,
        c.column_name, 
        c.data_type, 
        c.is_nullable, 
        c.column_default,
        (
          SELECT count(*) 
          FROM information_schema.table_constraints tc 
          JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
          WHERE tc.constraint_type = 'PRIMARY KEY' 
            AND tc.table_name = c.table_name 
            AND kcu.column_name = c.column_name
            AND tc.table_schema = 'public'
        ) as is_primary
      FROM information_schema.columns c
      WHERE c.table_schema = 'public'
      ORDER BY c.table_name, c.ordinal_position;
    `, [], config);

    for (const col of cols) {
      const tableName = col.table_name as string;
      if (schema[tableName]) {
        schema[tableName].columns.push({
          name: col.column_name as string,
          type: col.data_type as string,
          notNull: col.is_nullable === 'NO',
          isPrimaryKey: parseInt(String(col.is_primary), 10) > 0,
          defaultValue: col.column_default as string | null
        });
      }
    }

    // 3. Get all foreign keys in public schema
    const fks = await queryAll(`
      SELECT
          tc.table_name,
          kcu.column_name AS from_column,
          ccu.table_name AS to_table,
          ccu.column_name AS to_column
      FROM
          information_schema.table_constraints AS tc
          JOIN information_schema.key_column_usage AS kcu
            ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
          JOIN information_schema.constraint_column_usage AS ccu
            ON ccu.constraint_name = tc.constraint_name
            AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public';
    `, [], config);

    for (const fk of fks) {
      const tableName = fk.table_name as string;
      if (schema[tableName]) {
        schema[tableName].foreignKeys.push({
          fromColumn: fk.from_column as string,
          toTable: fk.to_table as string,
          toColumn: fk.to_column as string
        });
      }
    }
    return schema;
  }

  if (dialect === 'mysql') {
    // 1. Get all tables
    const tables = await queryAll(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE';
    `, [], config);

    for (const table of tables) {
      const tableName = table.TABLE_NAME as string || table.table_name as string;
      schema[tableName] = {
        columns: [],
        foreignKeys: []
      };
    }

    // 2. Get all columns in current database
    const cols = await queryAll(`
      SELECT 
        table_name,
        column_name, 
        data_type, 
        is_nullable, 
        column_default,
        column_key
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
      ORDER BY table_name, ordinal_position;
    `, [], config);

    for (const col of cols) {
      const tableName = col.TABLE_NAME as string || col.table_name as string;
      const colName = col.COLUMN_NAME as string || col.column_name as string;
      const colType = col.DATA_TYPE as string || col.data_type as string;
      const colNullable = col.IS_NULLABLE as string || col.is_nullable as string;
      const colDefault = col.COLUMN_DEFAULT as string | null || col.column_default as string | null;
      const colKey = col.COLUMN_KEY as string || col.column_key as string;

      if (schema[tableName]) {
        schema[tableName].columns.push({
          name: colName,
          type: colType,
          notNull: colNullable === 'NO',
          isPrimaryKey: colKey === 'PRI',
          defaultValue: colDefault
        });
      }
    }

    // 3. Get all foreign keys in current database
    const fks = await queryAll(`
      SELECT 
        table_name,
        column_name, 
        referenced_table_name, 
        referenced_column_name
      FROM information_schema.key_column_usage
      WHERE table_schema = DATABASE() AND referenced_table_name IS NOT NULL;
    `, [], config);

    for (const fk of fks) {
      const tableName = fk.TABLE_NAME as string || fk.table_name as string;
      const colName = fk.COLUMN_NAME as string || fk.column_name as string;
      const refTableName = fk.REFERENCED_TABLE_NAME as string || fk.referenced_table_name as string;
      const refColName = fk.REFERENCED_COLUMN_NAME as string || fk.referenced_column_name as string;

      if (schema[tableName]) {
        schema[tableName].foreignKeys.push({
          fromColumn: colName,
          toTable: refTableName,
          toColumn: refColName
        });
      }
    }
    return schema;
  }

  throw new Error(`Unsupported database dialect for schema retrieval: ${dialect}`);
}
