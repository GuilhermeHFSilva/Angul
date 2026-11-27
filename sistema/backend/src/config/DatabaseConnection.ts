import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import * as fs from 'fs';
import * as path from 'path';

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface QueryResult<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

export interface QueryExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
}

@Injectable()
export class DatabaseConnection implements QueryExecutor, OnModuleDestroy {
  private static instance: DatabaseConnection | null = null;

  private pool: Pool | null = null;
  private pglite: PGlite | null = null;
  private driver: 'pg' | 'pglite' | null = null;
  private initPromise: Promise<void> | null = null;

  constructor() {
    DatabaseConnection.instance = this;
  }

  public static getInstance(): DatabaseConnection {
    if (!DatabaseConnection.instance) {
      DatabaseConnection.instance = new DatabaseConnection();
    }
    return DatabaseConnection.instance;
  }

  public getDriver(): 'pg' | 'pglite' | null {
    return this.driver;
  }

  public async initialize(): Promise<void> {
    if (this.driver) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this.doInitialize().catch((err) => {
      this.initPromise = null;
      throw err;
    });
    return this.initPromise;
  }

  private async doInitialize(): Promise<void> {
    const preferredDriver = (process.env.DB_DRIVER || 'auto').toLowerCase();
    const allowFallback = process.env.DB_FALLBACK_PGLITE !== 'false';

    if (preferredDriver !== 'pglite') {
      const pool = new Pool({
        host: process.env.PGHOST || 'localhost',
        port: Number(process.env.PGPORT || 5432),
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD || 'postgres',
        database: process.env.PGDATABASE || 'tabela_de_vida',
        connectionString: process.env.DATABASE_URL || undefined,
        connectionTimeoutMillis: 2500,
        idleTimeoutMillis: 30000,
        max: 10,
      });

      try {
        await pool.query('SELECT 1');
        this.pool = pool;
        this.driver = 'pg';
        await this.ensureSeeded();
        return;
      } catch (err) {
        await pool.end().catch(() => undefined);
        if (!allowFallback && preferredDriver === 'pg') {
          throw err;
        }
      }
    }

    const dataDir =
      process.env.NODE_ENV === 'test'
        ? undefined
        : path.resolve(process.cwd(), '.pglite-data');
    if (dataDir && !fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    this.pglite = new PGlite(dataDir);
    await this.pglite.waitReady;
    this.driver = 'pglite';
    await this.ensureSeeded();
  }

  public resolveScriptSqlPath(): string {
    const candidates = [
      path.resolve(process.cwd(), 'database', 'script.sql'),
      path.resolve(process.cwd(), '..', 'script.sql'),
      path.resolve(__dirname, '..', '..', 'database', 'script.sql'),
      path.resolve(__dirname, '..', '..', '..', 'script.sql'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    throw new Error('Arquivo script.sql não encontrado nos caminhos esperados.');
  }

  private async ensureSeeded(): Promise<void> {
    try {
      const existsRes = await this.query<{ existe: string | null }>(
        "SELECT to_regclass('public.culturas')::text AS existe",
      );
      if (!existsRes.rows[0]?.existe) {
        await this.executeSqlScript(this.resolveScriptSqlPath());
        return;
      }

      const countRes = await this.query<{ total: string | number }>(
        'SELECT COUNT(*)::int AS total FROM culturas',
      );
      if (Number(countRes.rows[0]?.total || 0) === 0) {
        await this.executeSqlScript(this.resolveScriptSqlPath());
      }
    } catch {
      await this.executeSqlScript(this.resolveScriptSqlPath());
    }
  }

  public async executeSqlScript(filePath: string): Promise<void> {
    await this.initialize();
    const sql = fs.readFileSync(filePath, 'utf-8');
    if (this.driver === 'pg' && this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query(sql);
      } finally {
        client.release();
      }
      return;
    }
    if (this.driver === 'pglite' && this.pglite) {
      await this.pglite.exec(sql);
      return;
    }
    throw new Error('Nenhum driver de banco de dados inicializado.');
  }

  public async query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    await this.initialize();
    if (this.driver === 'pg' && this.pool) {
      const res = await this.pool.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    }
    if (this.driver === 'pglite' && this.pglite) {
      const res = await this.pglite.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    }
    throw new Error('Conexão com banco de dados não inicializada.');
  }

  public async withTransaction<T>(
    callback: (tx: QueryExecutor) => Promise<T>,
  ): Promise<T> {
    await this.initialize();

    if (this.driver === 'pg' && this.pool) {
      const client: PoolClient = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const tx: QueryExecutor = {
          query: async <R extends QueryResultRow>(
            sql: string,
            params: unknown[] = [],
          ): Promise<QueryResult<R>> => {
            const res = await client.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
          },
        };
        const result = await callback(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    }

    if (this.driver === 'pglite' && this.pglite) {
      return this.pglite.transaction(async (pgTx) => {
        const tx: QueryExecutor = {
          query: async <R extends QueryResultRow>(
            sql: string,
            params: unknown[] = [],
          ): Promise<QueryResult<R>> => {
            const res = await pgTx.query<R>(sql, params);
            return {
              rows: res.rows,
              rowCount: res.affectedRows ?? res.rows.length,
            };
          },
        };
        return callback(tx);
      });
    }

    throw new Error('Conexão com banco de dados não inicializada.');
  }

  public async checkHealth(): Promise<{
    ok: boolean;
    driver: 'pg' | 'pglite' | null;
    culturas: number;
    cenarios: number;
  }> {
    await this.initialize();
    const res = await this.query<{ culturas: number; cenarios: number }>(
      `SELECT
        (SELECT COUNT(*)::int FROM culturas) AS culturas,
        (SELECT COUNT(*)::int FROM cenarios_analiticos) AS cenarios`,
    );
    return {
      ok: true,
      driver: this.driver,
      culturas: Number(res.rows[0]?.culturas || 0),
      cenarios: Number(res.rows[0]?.cenarios || 0),
    };
  }

  public async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end().catch(() => undefined);
      this.pool = null;
    }
    if (this.pglite) {
      await this.pglite.close().catch(() => undefined);
      this.pglite = null;
    }
    this.driver = null;
    this.initPromise = null;
  }

  public async onModuleDestroy(): Promise<void> {
    await this.close();
  }
}
