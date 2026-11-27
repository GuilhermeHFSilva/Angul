import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AddressInfo } from 'net';
import { AppServer } from './AppServer';
import { DatabaseConnection } from './config/DatabaseConnection';
import { LifeTableMathEngine } from './services/LifeTableMathEngine';

describe('Backend NestJS + PostgreSQL (PGlite) + LifeTableMathEngine', () => {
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

  it('deve validar script.sql com 9 tabelas, 2 views, 8 culturas, 30 pragas, 4 áreas UniRV e 3 cenários', async () => {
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
    const totalPragas = culturas.reduce((acc, c) => acc + c.pragas.length, 0);
    expect(totalPragas).toBe(30);

    const areasRes = await fetch(`${baseUrl}/catalogo/areas-unirv`);
    expect(areasRes.status).toBe(200);
    const areas = (await areasRes.json()) as unknown[];
    expect(areas.length).toBe(4);

    const cenariosRes = await fetch(`${baseUrl}/cenarios`);
    expect(cenariosRes.status).toBe(200);
    const cenarios = (await cenariosRes.json()) as unknown[];
    expect(cenarios.length).toBe(3);
  });

  it('LifeTableMathEngine deve calcular Lx, dx, lx, 100qx, 100rx (dois modos), kx, MIx e guarda de zero', () => {
    const engine = new LifeTableMathEngine();
    const stages = ['Ovo', 'Ninfa 1', 'Ninfa 2', 'Adulto'];
    const plot = {
      numeroTalhao: 1,
      nomeTalhao: 'Talhão 1',
      contagensPorFase: [
        [50, 50], // L0 = 100
        [25, 25], // L1 = 50
        [10, 10], // L2 = 20
        [5, 5],   // L3 = 10
      ],
    };

    const ecol = engine.computeLifeTableForPlot(plot, stages, false);
    expect(ecol.L0).toBe(100);
    expect(ecol.adultSurvivors).toBe(10);
    expect(ecol.rows[0].dx).toBe(50);
    expect(ecol.rows[0].hundredQx).toBeCloseTo(50, 4);
    expect(ecol.rows[0].hundredRx).toBeCloseTo(50, 4);
    expect(ecol.rows[1].hundredRx).toBeCloseTo(30, 4);
    expect(ecol.rows[0].kx).toBeCloseTo(Math.log10(100) - Math.log10(50), 6);
    expect(ecol.kTotal).toBeCloseTo(1.0, 6);

    const planilha = engine.computeLifeTableForPlot(plot, stages, true);
    expect(planilha.rows[1].hundredRx).toBeCloseTo((30 / 100) * 100, 4);

    // Guarda RN016 para Lx = 0
    const zeroPlot = {
      numeroTalhao: 2,
      nomeTalhao: 'Talhão Zero',
      contagensPorFase: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
    };
    const zeroTable = engine.computeLifeTableForPlot(zeroPlot, stages, false);
    expect(Number.isFinite(zeroTable.kTotal)).toBe(true);
    expect(zeroTable.kTotal).toBe(0);

    // Tabela Média + MIx
    const mean = engine.computeMeanLifeTable([plot], stages, false);
    expect(mean.rows[0].MIx).toBeCloseTo(10 * (50 / 50), 4);
    expect(mean.rows[0].percentMIx).toBeCloseTo(10, 4);
  });

  it('deve suportar ciclo CRUD completo, mover-regiao, duplicar e impedir exclusão do último cenário', async () => {
    // 1. Criar cenário
    const createRes = await fetch(`${baseUrl}/cenarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Teste Integração Soja',
        criadoPor: 'Eng. Agr. Teste',
        culturaId: 'soja',
        pragaId: 'percevejo-marrom',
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

    // 2. Atualizar célula
    const patchRes = await fetch(
      `${baseUrl}/cenarios/${created.id}/talhoes/1/contagem`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ordemFase: 0,
          indiceAmostra: 0,
          quantidadeIndividuos: 42,
        }),
      },
    );
    expect(patchRes.status).toBe(200);

    // 3. Mover região do talhão 1 para CTC COMIGO
    const moveRes = await fetch(
      `${baseUrl}/cenarios/${created.id}/talhoes/1/mover-regiao`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: -17.7625, longitude: -51.0335 }),
      },
    );
    expect(moveRes.status).toBe(200);
    const moved = (await moveRes.json()) as {
      talhoes: Array<{ areaExperimentalId: string | null }>;
    };
    expect(moved.talhoes[0].areaExperimentalId).toBe('ctc-comigo');

    // 4. Duplicar cenário
    const dupRes = await fetch(`${baseUrl}/cenarios/${created.id}/duplicar`, {
      method: 'POST',
    });
    expect(dupRes.status).toBe(201);
    const dup = (await dupRes.json()) as { id: string; nome: string };
    expect(dup.nome).toContain('(Cópia)');

    // 5. Atualizar metadados
    const putRes = await fetch(`${baseUrl}/cenarios/${dup.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: 'Cenário Atualizado',
        criadoPor: 'Dr. Novak',
        observacoes: 'Observação técnica atualizada',
      }),
    });
    expect(putRes.status).toBe(200);

    // 6. Excluir cenários extras até restar 1 e validar bloqueio RN006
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

    // 7. Restaurar seed
    const seedRes = await fetch(`${baseUrl}/database/seed`, { method: 'POST' });
    expect(seedRes.status).toBe(200);

    // 8. Validar erro 404 estruturado
    const notFoundRes = await fetch(`${baseUrl}/cenarios/inexistente-999`);
    expect(notFoundRes.status).toBe(404);
    const errBody = (await notFoundRes.json()) as { status: number; erro: string };
    expect(errBody.status).toBe(404);
    expect(errBody.erro).toBeTruthy();
  });
});
