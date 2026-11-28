import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AddressInfo } from 'net';
import { AppServer } from './AppServer';
import { DatabaseConnection } from './config/DatabaseConnection';
import { CompleteEcologicalAnalysis } from './models/DomainModels';

describe('Backend NestJS + script.sql Oficial do Professor + Precisão dados.xlsx', () => {
  let server: AppServer;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DB_DRIVER = 'pglite';

    server = new AppServer(0);
    const app = await server.createApp();
    await app.listen(0);
    const addr = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}/api`;
  }, 30000);

  afterAll(async () => {
    await server.stop();
  });

  it('deve validar script.sql oficial (9 tabelas, 2 views, 8 culturas, 30 pragas, 4 áreas UniRV, 3 cenários)', async () => {
    const db = DatabaseConnection.getInstance();
    const tablesRes = await db.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    expect(Number(tablesRes.rows[0].total)).toBe(9);

    const viewsRes = await db.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM information_schema.views
       WHERE table_schema = 'public'`,
    );
    expect(Number(viewsRes.rows[0].total)).toBe(2);

    const culturasRes = await fetch(`${baseUrl}/catalogo/culturas`);
    expect(culturasRes.status).toBe(200);
    const culturas = (await culturasRes.json()) as Array<{
      id: string;
      pragas: unknown[];
    }>;
    expect(culturas.length).toBe(8);
    expect(culturas.reduce((acc, c) => acc + c.pragas.length, 0)).toBe(30);

    const areasRes = await fetch(`${baseUrl}/catalogo/areas-unirv`);
    expect(areasRes.status).toBe(200);
    const areas = (await areasRes.json()) as unknown[];
    expect(areas.length).toBe(4);

    const cenariosRes = await fetch(`${baseUrl}/cenarios`);
    expect(cenariosRes.status).toBe(200);
    const cenarios = (await cenariosRes.json()) as Array<{ id: string }>;
    expect(cenarios.length).toBe(3);
    expect(cenarios.map((c) => c.id)).toContain('cen-unirv-01');
  });

  it('deve reproduzir exatamente os números da planilha oficial dados.xlsx para cen-unirv-01', async () => {
    const res = await fetch(`${baseUrl}/cenarios/cen-unirv-01`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { analise: CompleteEcologicalAnalysis };
    const { analise } = body;

    // Talhão 1 (dados.xlsx R3:R9)
    const t1 = analise.plotLifeTables[0];
    expect(t1.L0).toBe(101);
    expect(t1.adultSurvivors).toBe(36);
    expect(t1.totalMortalityPct).toBeCloseTo(64.3564, 3);
    expect(t1.kTotal).toBeCloseTo(0.4480, 4);
    expect(t1.rows[0].kx).toBeCloseTo(0.1981, 4);
    expect(t1.rows[3].kx).toBeCloseTo(0.1996, 4);

    // Tabela Média Base 1.000 (dados.xlsx R84:R110 e Figura 14 DERS)
    const mean = analise.meanLifeTable;
    expect(mean.mortalidadeTotalMediaPct).toBeCloseTo(73.3593, 3);
    expect(mean.epMortalidadeTotalPct).toBeCloseTo(3.7091, 3);
    expect(mean.kTotalMedio).toBeCloseTo(0.5745, 4);
    expect(mean.rows[0].meanStdDx).toBeCloseTo(426.7029, 3);
    expect(mean.rows[0].percentMIx).toBeCloseTo(19.83, 1);
    expect(mean.rows[3].percentMIx).toBeCloseTo(12.52, 1);

    // Estágio Crítico (Podoler & Rogers / dados.xlsx Sheet Ovo)
    expect(analise.criticalStage?.stageName).toBe('Ovo (Ov)');
    expect(analise.criticalStage?.slopeB).toBeCloseTo(0.4391, 4);
    expect(analise.criticalStage?.r).toBeCloseTo(0.7005, 4);
    expect(analise.criticalStage?.rSquared).toBeCloseTo(0.4906, 4);
    expect(analise.criticalStage?.fStat).toBeCloseTo(7.7062, 3);
    expect(analise.criticalStage?.pValue).toBeCloseTo(0.0241, 4);
  });

  it('deve suportar CRUD completo, mover-regiao, duplicar e bloqueio de exclusão do último cenário', async () => {
    const createRes = await fetch(`${baseUrl}/cenarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Teste Integração Soja UniRV',
        criadoPor: 'Eng. Agr. Teste',
        culturaId: 'soja',
        pragaId: 'euschistus-heros',
        quantidadeTalhoes: 3,
        amostrasPorTalhao: 5,
        iniciarZerado: false,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      id: string;
      talhoes: Array<{ numeroTalhao: number; amostras: unknown[] }>;
    };
    expect(created.talhoes.length).toBe(3);
    expect(created.talhoes[0].amostras.length).toBe(5);

    const patchRes = await fetch(
      `${baseUrl}/cenarios/${created.id}/talhoes/1/contagem`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ordemFase: 0,
          indiceAmostra: 0,
          quantidadeIndividuos: 15,
        }),
      },
    );
    expect(patchRes.status).toBe(200);

    const moveRes = await fetch(
      `${baseUrl}/cenarios/${created.id}/talhoes/1/mover-regiao`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: -17.766444, longitude: -51.037503 }),
      },
    );
    expect(moveRes.status).toBe(200);
    const moved = (await moveRes.json()) as {
      talhoes: Array<{ areaExperimentalId: string | null }>;
    };
    expect(moved.talhoes[0].areaExperimentalId).toBe('ctc-comigo');

    const dupRes = await fetch(`${baseUrl}/cenarios/${created.id}/duplicar`, {
      method: 'POST',
    });
    expect(dupRes.status).toBe(201);
    const dup = (await dupRes.json()) as { id: string; nome: string };
    expect(dup.nome).toContain('(Cópia)');

    const allRes = await fetch(`${baseUrl}/cenarios`);
    const all = (await allRes.json()) as Array<{ id: string }>;
    for (let i = 1; i < all.length; i++) {
      const del = await fetch(`${baseUrl}/cenarios/${all[i].id}`, {
        method: 'DELETE',
      });
      expect(del.status).toBe(200);
    }

    const blockDel = await fetch(`${baseUrl}/cenarios/${all[0].id}`, {
      method: 'DELETE',
    });
    expect(blockDel.status).toBe(400);

    const seedRes = await fetch(`${baseUrl}/database/seed`, { method: 'POST' });
    expect(seedRes.status).toBe(200);
  });
});
