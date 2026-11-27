-- ============================================================================
-- SISTEMA WEB DE TABELA DE VIDA ECOLÓGICA E ANÁLISE DE FATOR-CHAVE (UniRV)
-- Script DDL + DML Completo (9 Tabelas, 2 Views Analíticas e Carga Inicial)
-- ============================================================================

DROP VIEW IF EXISTS vw_soma_fases_por_talhao;
DROP VIEW IF EXISTS vw_resumo_cenarios;

DROP TABLE IF EXISTS contagens_fase CASCADE;
DROP TABLE IF EXISTS amostras_coleta CASCADE;
DROP TABLE IF EXISTS talhoes CASCADE;
DROP TABLE IF EXISTS cenario_fases CASCADE;
DROP TABLE IF EXISTS cenarios_analiticos CASCADE;
DROP TABLE IF EXISTS pragas CASCADE;
DROP TABLE IF EXISTS culturas CASCADE;
DROP TABLE IF EXISTS areas_experimentais CASCADE;
DROP TABLE IF EXISTS usuarios CASCADE;

-- ============================================================================
-- 1. TABELAS NORMALIZADAS (9 TABELAS)
-- ============================================================================

CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(140) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    cargo VARCHAR(120) NOT NULL,
    instituicao VARCHAR(140) NOT NULL DEFAULT 'Universidade de Rio Verde (UniRV)',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE areas_experimentais (
    id VARCHAR(64) PRIMARY KEY,
    nome VARCHAR(180) NOT NULL,
    subtitulo VARCHAR(180) NOT NULL,
    localizacao VARCHAR(180) NOT NULL,
    hectares NUMERIC(10, 2) NOT NULL CHECK (hectares > 0),
    lat_centro DOUBLE PRECISION NOT NULL,
    lng_centro DOUBLE PRECISION NOT NULL,
    poligono_coords JSONB NOT NULL,
    cor_poligono VARCHAR(24) NOT NULL DEFAULT '#b8860b',
    descricao TEXT NOT NULL
);

CREATE TABLE culturas (
    id VARCHAR(64) PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    nome_cientifico VARCHAR(160) NOT NULL,
    familia VARCHAR(120) NOT NULL,
    descricao TEXT NOT NULL,
    icone VARCHAR(255) NOT NULL,
    cor_tema VARCHAR(24) NOT NULL DEFAULT '#2d5a3d',
    ordem_exibicao INT NOT NULL DEFAULT 1
);

CREATE TABLE pragas (
    id VARCHAR(64) PRIMARY KEY,
    cultura_id VARCHAR(64) NOT NULL REFERENCES culturas(id) ON DELETE CASCADE,
    nome VARCHAR(140) NOT NULL,
    nome_cientifico VARCHAR(160) NOT NULL,
    ordem_taxonomica VARCHAR(80) NOT NULL,
    familia_taxonomica VARCHAR(100) NOT NULL,
    severidade VARCHAR(24) NOT NULL CHECK (severidade IN ('Principal', 'Chave', 'Secundária')),
    descricao_dano TEXT NOT NULL,
    icone VARCHAR(255) NOT NULL,
    fases_sugeridas JSONB NOT NULL
);

CREATE TABLE cenarios_analiticos (
    id VARCHAR(64) PRIMARY KEY,
    nome VARCHAR(200) NOT NULL,
    criado_por VARCHAR(140) NOT NULL,
    usuario_id INT REFERENCES usuarios(id) ON DELETE SET NULL,
    cultura_id VARCHAR(64) NOT NULL REFERENCES culturas(id) ON DELETE RESTRICT,
    praga_id VARCHAR(64) NOT NULL REFERENCES pragas(id) ON DELETE RESTRICT,
    observacoes TEXT NOT NULL DEFAULT '',
    usar_100rx_planilha BOOLEAN NOT NULL DEFAULT FALSE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE cenario_fases (
    id SERIAL PRIMARY KEY,
    cenario_id VARCHAR(64) NOT NULL REFERENCES cenarios_analiticos(id) ON DELETE CASCADE,
    ordem_fase INT NOT NULL CHECK (ordem_fase >= 0),
    nome_fase VARCHAR(100) NOT NULL,
    UNIQUE (cenario_id, ordem_fase)
);

CREATE TABLE talhoes (
    id SERIAL PRIMARY KEY,
    cenario_id VARCHAR(64) NOT NULL REFERENCES cenarios_analiticos(id) ON DELETE CASCADE,
    area_experimental_id VARCHAR(64) REFERENCES areas_experimentais(id) ON DELETE SET NULL,
    numero_talhao INT NOT NULL CHECK (numero_talhao >= 1),
    nome_talhao VARCHAR(120) NOT NULL,
    lat_centro DOUBLE PRECISION NOT NULL,
    lng_centro DOUBLE PRECISION NOT NULL,
    UNIQUE (cenario_id, numero_talhao)
);

CREATE TABLE amostras_coleta (
    id SERIAL PRIMARY KEY,
    talhao_id INT NOT NULL REFERENCES talhoes(id) ON DELETE CASCADE,
    indice_amostra INT NOT NULL CHECK (indice_amostra >= 0),
    codigo_amostra VARCHAR(40) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    UNIQUE (talhao_id, indice_amostra)
);

CREATE TABLE contagens_fase (
    id SERIAL PRIMARY KEY,
    talhao_id INT NOT NULL REFERENCES talhoes(id) ON DELETE CASCADE,
    ordem_fase INT NOT NULL CHECK (ordem_fase >= 0),
    indice_amostra INT NOT NULL CHECK (indice_amostra >= 0),
    quantidade_individuos INT NOT NULL DEFAULT 0 CHECK (quantidade_individuos >= 0),
    UNIQUE (talhao_id, ordem_fase, indice_amostra)
);

-- ============================================================================
-- 2. ÍNDICES DE PERFORMANCE
-- ============================================================================

CREATE INDEX idx_pragas_cultura ON pragas(cultura_id);
CREATE INDEX idx_cenarios_cultura_praga ON cenarios_analiticos(cultura_id, praga_id);
CREATE INDEX idx_cenario_fases_cenario ON cenario_fases(cenario_id, ordem_fase);
CREATE INDEX idx_talhoes_cenario ON talhoes(cenario_id, numero_talhao);
CREATE INDEX idx_talhoes_area ON talhoes(area_experimental_id);
CREATE INDEX idx_amostras_talhao ON amostras_coleta(talhao_id, indice_amostra);
CREATE INDEX idx_contagens_talhao ON contagens_fase(talhao_id, ordem_fase, indice_amostra);

-- ============================================================================
-- 3. VIEWS ANALÍTICAS (2 VIEWS)
-- ============================================================================

CREATE OR REPLACE VIEW vw_resumo_cenarios AS
SELECT
    c.id,
    c.nome,
    c.criado_por,
    c.cultura_id,
    cu.nome AS cultura_nome,
    c.praga_id,
    pr.nome AS praga_nome,
    c.usar_100rx_planilha,
    c.criado_em,
    c.atualizado_em,
    (SELECT COUNT(*) FROM talhoes t WHERE t.cenario_id = c.id)::INT AS total_talhoes,
    COALESCE((
        SELECT COUNT(*)
        FROM amostras_coleta a
        JOIN talhoes t2 ON t2.id = a.talhao_id
        WHERE t2.cenario_id = c.id AND t2.numero_talhao = 1
    ), 0)::INT AS amostras_por_talhao,
    (SELECT COUNT(*) FROM cenario_fases cf WHERE cf.cenario_id = c.id)::INT AS total_fases
FROM cenarios_analiticos c
JOIN culturas cu ON cu.id = c.cultura_id
JOIN pragas pr ON pr.id = c.praga_id;

CREATE OR REPLACE VIEW vw_soma_fases_por_talhao AS
SELECT
    t.cenario_id,
    t.id AS talhao_id,
    t.numero_talhao,
    t.nome_talhao,
    t.area_experimental_id,
    cf.ordem_fase,
    cf.nome_fase,
    COALESCE(SUM(co.quantidade_individuos), 0)::INT AS total_individuos
FROM talhoes t
JOIN cenario_fases cf ON cf.cenario_id = t.cenario_id
LEFT JOIN contagens_fase co ON co.talhao_id = t.id AND co.ordem_fase = cf.ordem_fase
GROUP BY t.cenario_id, t.id, t.numero_talhao, t.nome_talhao, t.area_experimental_id, cf.ordem_fase, cf.nome_fase
ORDER BY t.cenario_id, t.numero_talhao, cf.ordem_fase;

-- ============================================================================
-- 4. CARGA INICIAL: USUÁRIOS (4 REGISTROS)
-- ============================================================================

INSERT INTO usuarios (nome, email, cargo, instituicao) VALUES
('Eng. Agr. Dr. Sergio Souza Novak', 'sergio.novak@unirv.edu.br', 'Professor / Pesquisador Titular', 'Universidade de Rio Verde (UniRV)'),
('Equipe MIP — Agronomia UniRV', 'mip.agronomia@unirv.edu.br', 'Núcleo de Manejo Integrado de Pragas', 'Universidade de Rio Verde (UniRV)'),
('Lab. Entomologia Agrícola — PPGPV', 'entomologia.ppgpv@unirv.edu.br', 'Programa de Pós-Graduação em Produção Vegetal', 'Universidade de Rio Verde (UniRV)'),
('Guilherme Henrique Ferreira Silva', 'guilherme.silva@academico.unirv.edu.br', 'Pesquisador de Iniciação Científica', 'Universidade de Rio Verde (UniRV)');

-- ============================================================================
-- 5. CARGA INICIAL: 4 ÁREAS EXPERIMENTAIS DA UniRV (RIO VERDE - GO)
-- ============================================================================

INSERT INTO areas_experimentais (id, nome, subtitulo, localizacao, hectares, lat_centro, lng_centro, poligono_coords, cor_poligono, descricao) VALUES
(
    'fontes-do-saber',
    'Fazenda Experimental Fontes do Saber',
    'Campus Universitário UniRV',
    'Rio Verde — GO (Setor Universitário)',
    145.00,
    -17.7865,
    -50.9620,
    '[[-17.7825,-50.9675],[-17.7825,-50.9565],[-17.7905,-50.9565],[-17.7905,-50.9675]]'::jsonb,
    '#b8860b',
    'Área institucional de 145,0 ha subdividida em glebas experimentais de Soja, Milho, Algodão e Sorgo.'
),
(
    'ctc-comigo',
    'Estação Experimental CTC COMIGO',
    'Anel Viário — Centro Tecnológico COMIGO',
    'Rio Verde — GO (Anel Viário)',
    220.00,
    -17.7625,
    -51.0335,
    '[[-17.7575,-51.0405],[-17.7575,-51.0265],[-17.7675,-51.0265],[-17.7675,-51.0405]]'::jsonb,
    '#2d5a3d',
    'Complexo de 220,0 ha dedicado a ensaios fitossanitários de alta precisão e avaliação de cultivares no Cerrado.'
),
(
    'darv-br060',
    'Campo Experimental Tecnológico (DARV)',
    'Distrito Agroindustrial (DARV / BR-060)',
    'Rio Verde — GO (Rodovia BR-060)',
    180.00,
    -17.8280,
    -50.8890,
    '[[-17.8235,-50.8950],[-17.8235,-50.8830],[-17.8325,-50.8830],[-17.8325,-50.8950]]'::jsonb,
    '#b5452e',
    'Polígono de 180,0 ha voltado ao monitoramento de pragas polífagas em sucessão Soja–Milho Safrinha.'
),
(
    'vale-rio-verdao',
    'Estação Agronômica Vale do Rio Verdão',
    'Montividiu / Rio Verde (Pivô Central)',
    'Rio Verde / Montividiu — GO',
    310.00,
    -17.5950,
    -51.1150,
    '[[-17.5890,-51.1230],[-17.5890,-51.1070],[-17.6010,-51.1070],[-17.6010,-51.1230]]'::jsonb,
    '#4a6b82',
    'Área irrigada sob pivô central de 310,0 ha com alta pressão populacional de percevejos e lepidópteros.'
);

-- ============================================================================
-- 6. CARGA INICIAL: 8 CULTURAS AGRÍCOLAS
-- ============================================================================

INSERT INTO culturas (id, nome, nome_cientifico, familia, descricao, icone, cor_tema, ordem_exibicao) VALUES
('soja', 'Soja', 'Glycine max', 'Fabaceae', 'Principal oleaginosa do agronegócio brasileiro, suscetível a desfolhadores e percevejos sugadores de vagens.', 'assets/culturas/soja.svg', '#3a6b35', 1),
('milho', 'Milho', 'Zea mays', 'Poaceae', 'Gramínea de alto potencial produtivo cultivada em safra e safrinha, alvo de lagartas e cigarrinhas.', 'assets/culturas/milho.svg', '#b8860b', 2),
('algodao', 'Algodão', 'Gossypium hirsutum', 'Malvaceae', 'Fibra vegetal de elevado valor agregado com complexo fenológico exigente em manejo fitossanitário.', 'assets/culturas/algodao.svg', '#4b6b53', 3),
('cafe', 'Café', 'Coffea arabica', 'Rubiaceae', 'Cultura perene de alto valor comercial monitorada para broca-dos-frutos, bicho-mineiro e ácaros.', 'assets/culturas/cafe.svg', '#6b4226', 4),
('cana', 'Cana-de-Açúcar', 'Saccharum officinarum', 'Poaceae', 'Cultura semiperene bioenergética de alta biomassa para açúcar e etanol no Centro-Oeste.', 'assets/culturas/cana.svg', '#4d7c2b', 5),
('feijao', 'Feijão', 'Phaseolus vulgaris', 'Fabaceae', 'Leguminosa alimentícia de ciclo curto altamente suscetível a insetos vetores de viroses e vaquinhas.', 'assets/culturas/feijao.svg', '#7c5333', 6),
('trigo', 'Trigo', 'Triticum aestivum', 'Poaceae', 'Cereal de inverno e cerrado irrigado monitorado para pulgões transmissores de viroses e percevejos.', 'assets/culturas/trigo.svg', '#a67c2e', 7),
('sorgo', 'Sorgo', 'Sorghum bicolor', 'Poaceae', 'Cultura rústica tolerante ao estresse hídrico na safrinha, hospedeira de pulgões e lagartas.', 'assets/culturas/sorgo.svg', '#8a4f2d', 8);

-- ============================================================================
-- 7. CARGA INICIAL: 30 PRAGAS AGRÍCOLAS VINCULADAS ÀS 8 CULTURAS
-- ============================================================================

INSERT INTO pragas (id, cultura_id, nome, nome_cientifico, ordem_taxonomica, familia_taxonomica, severidade, descricao_dano, icone, fases_sugeridas) VALUES
-- SOJA (5 pragas)
('percevejo-marrom', 'soja', 'Percevejo-marrom', 'Euschistus heros', 'Hemiptera', 'Pentatomidae', 'Chave', 'Suga grãos e vagens causando retenção foliar (soja louca) e redução direta de peso e qualidade fisiológica.', 'assets/pragas/hemiptera.svg', '["Ovo (Ov)","Ninfa 1 (N1)","Ninfa 2 (N2)","Ninfa 3 (N3)","Ninfa 4 (N4)","Adulto (Ad)"]'::jsonb),
('lagarta-da-soja', 'soja', 'Lagarta-da-soja', 'Anticarsia gemmatalis', 'Lepidoptera', 'Erebidae', 'Principal', 'Desfolhador severo capaz de consumir até 100% da área foliar do dossel durante o estádio vegetativo e reprodutivo.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Larva L4","Pupa","Adulto"]'::jsonb),
('lagarta-falsa-medideira', 'soja', 'Lagarta-falsa-medideira', 'Chrysodeixis includens', 'Lepidoptera', 'Noctuidae', 'Chave', 'Alimenta-se do parênquima foliar deixando as nervuras intactas (aspecto rendilhado) no terço médio e inferior.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Larva L4","Pupa","Adulto"]'::jsonb),
('percevejo-verde', 'soja', 'Percevejo-verde', 'Nezara viridula', 'Hemiptera', 'Pentatomidae', 'Principal', 'Perfura vagens em enchimento provocando chochamento de grãos, manchas escuras e abertura para fungos.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Ninfa 5","Adulto"]'::jsonb),
('mosca-branca-soja', 'soja', 'Mosca-branca', 'Bemisia tabaci', 'Hemiptera', 'Aleyrodidae', 'Secundária', 'Suga seiva elaborada, excreta honeydew favorecendo fumagina e transmite o vírus da necrose da haste.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4 (Pupário)","Adulto"]'::jsonb),

-- MILHO (4 pragas)
('lagarta-do-cartucho', 'milho', 'Lagarta-do-cartucho', 'Spodoptera frugiperda', 'Lepidoptera', 'Noctuidae', 'Chave', 'Destrói o cartucho foliar e pode atacar a espiga, causando falhas no estande e perdas de até 50% na produtividade.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Larva L4","Pupa","Adulto"]'::jsonb),
('cigarrinha-do-milho', 'milho', 'Cigarrinha-do-milho', 'Dalbulus maidis', 'Hemiptera', 'Cicadellidae', 'Chave', 'Vetor obrigatório dos enfezamentos pálido e vermelho e do vírus da risca, comprometendo espigas e colmos.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Ninfa 5","Adulto"]'::jsonb),
('lagarta-da-espiga', 'milho', 'Lagarta-da-espiga', 'Helicoverpa zea', 'Lepidoptera', 'Noctuidae', 'Principal', 'Consome os estilos-estigmas (cabelos) e os grãos leitosos da ponta da espiga, favorecendo micotoxinas.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Larva L4","Pupa","Adulto"]'::jsonb),
('percevejo-barriga-verde', 'milho', 'Percevejo-barriga-verde', 'Diceraeus melacanthus', 'Hemiptera', 'Pentatomidae', 'Principal', 'Ataca plântulas recém-emergidas na base do colmo injetando toxinas que causam perfilhamento e morte do ponto de crescimento.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Adulto"]'::jsonb),

-- ALGODÃO (4 pragas)
('bicudo-do-algodoeiro', 'algodao', 'Bicudo-do-algodoeiro', 'Anthonomus grandis', 'Coleoptera', 'Curculionidae', 'Chave', 'Realiza oviposição e alimentação dentro dos botões florais e maçãs, provocando queda prematura e perda total de fibra.', 'assets/pragas/coleoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),
('lagarta-das-macas', 'algodao', 'Lagarta-das-maçãs', 'Chloridea virescens', 'Lepidoptera', 'Noctuidae', 'Principal', 'Perfura botões florais e maçãs em formação, destruindo estruturas reprodutivas e expondo o capulho a patógenos.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Larva L4","Pupa","Adulto"]'::jsonb),
('curuquere-algodoeiro', 'algodao', 'Curuquerê-do-algodoeiro', 'Alabama argillacea', 'Lepidoptera', 'Erebidae', 'Principal', 'Desfolhador voraz que reduz a área fotossintética e suja a pluma aberta durante a colheita.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),
('pulgao-do-algodoeiro', 'algodao', 'Pulgão-do-algodoeiro', 'Aphis gossypii', 'Hemiptera', 'Aphididae', 'Secundária', 'Transmite a virose do mosaico das nervuras (doença azul) e provoca encarquilhamento severo do ponteiro.', 'assets/pragas/hemiptera.svg', '["Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Adulto"]'::jsonb),

-- CAFÉ (4 pragas)
('bicho-mineiro-cafe', 'cafe', 'Bicho-mineiro-do-cafeeiro', 'Leucoptera coffeella', 'Lepidoptera', 'Lyonetiidae', 'Chave', 'As larvas constroem minas necrosadas nas folhas provocando desfolha acentuada e queda de produtividade na safra seguinte.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),
('broca-do-cafe', 'cafe', 'Broca-do-café', 'Hypothenemus hampei', 'Coleoptera', 'Curculionidae', 'Chave', 'Perfura a coroa do fruto cereja até a semente, causando queda de chumbinhos, perda de peso e depreciação da bebida.', 'assets/pragas/coleoptera.svg', '["Ovo","Larva L1","Larva L2","Pupa","Adulto"]'::jsonb),
('cigarra-do-cafeeiro', 'cafe', 'Cigarra-do-cafeeiro', 'Quesada gigas', 'Hemiptera', 'Cicadidae', 'Principal', 'Ninfas subterrâneas sugam continuamente a seiva das raízes causando depauperamento progressivo da lavoura.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Adulto"]'::jsonb),
('cochonilha-roseta', 'cafe', 'Cochonilha-da-roseta', 'Planococcus citri', 'Hemiptera', 'Pseudococcidae', 'Secundária', 'Aloja-se nas rosetas florais e frutos jovens sugando seiva e provocando secamento dos botões.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Adulto"]'::jsonb),

-- CANA-DE-AÇÚCAR (3 pragas)
('broca-da-cana', 'cana', 'Broca-da-cana', 'Diatraea saccharalis', 'Lepidoptera', 'Crambidae', 'Chave', 'Abre galerias longitudinais nos colmos causando morte da gema apical (coração morto), tombamento e podridão vermelha.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Larva L4","Pupa","Adulto"]'::jsonb),
('cigarrinha-das-raizes', 'cana', 'Cigarrinha-das-raízes', 'Mahanarva fimbriolata', 'Hemiptera', 'Cercopidae', 'Chave', 'Ninfas sugam raízes sob a palhada e adultos injetam toxinas nas folhas (queima da cana), reduzindo drasticamente o ATR.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Ninfa 5","Adulto"]'::jsonb),
('bicudo-da-cana', 'cana', 'Gorgulho-da-cana', 'Sphenophorus levis', 'Coleoptera', 'Curculionidae', 'Principal', 'Larvas abrem galerias nos rizomas e base dos colmos provocando falhas de rebrota e morte de touceiras.', 'assets/pragas/coleoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),

-- FEIJÃO (4 pragas)
('mosca-branca-feijao', 'feijao', 'Mosca-branca-do-feijoeiro', 'Bemisia tabaci MEAM1', 'Hemiptera', 'Aleyrodidae', 'Chave', 'Principal vetor do mosaico-dourado do feijoeiro, doença viral capaz de inviabilizar totalmente a produção de vagens.', 'assets/pragas/hemiptera.svg', '["Ovo","Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Adulto"]'::jsonb),
('vaquinha-verde-amarela', 'feijao', 'Vaquinha-verde-amarela', 'Diabrotica speciosa', 'Coleoptera', 'Chrysomelidae', 'Principal', 'Adultos perfuram folhas reduzindo área fotossintética enquanto larvas subterrâneas danificam raízes e nódulos.', 'assets/pragas/coleoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),
('tripes-do-feijoeiro', 'feijao', 'Tripes-do-feijoeiro', 'Caliothrips phaseoli', 'Thysanoptera', 'Thripidae', 'Secundária', 'Raspa a epiderme foliar e floral sugando conteúdo celular, gerando aspecto prateado e abortamento de flores.', 'assets/pragas/thysanoptera.svg', '["Ovo","Larva 1","Larva 2","Pré-pupa","Pupa","Adulto"]'::jsonb),
('lagarta-elasmo', 'feijao', 'Lagarta-elasmo', 'Elasmopalpus lignosellus', 'Lepidoptera', 'Pyralidae', 'Principal', 'Penetra no colo de plântulas jovens abrindo galeria ascendente que provoca murcha e morte rápida do estande.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),

-- TRIGO (3 pragas)
('pulgao-da-espiga', 'trigo', 'Pulgão-da-espiga', 'Sitobion avenae', 'Hemiptera', 'Aphididae', 'Chave', 'Coloniza espigas em enchimento reduzindo o peso hectolítrico dos grãos e transmitindo o vírus do nanismo amarelo (BYDV).', 'assets/pragas/hemiptera.svg', '["Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Adulto"]'::jsonb),
('pulgao-verde-cereais', 'trigo', 'Pulgão-verde-dos-cereais', 'Schizaphis graminum', 'Hemiptera', 'Aphididae', 'Principal', 'Injeta saliva fitotóxica nas folhas causando clorose e necrose precoce no perfilhamento.', 'assets/pragas/hemiptera.svg', '["Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Adulto"]'::jsonb),
('coro-do-trigo', 'trigo', 'Coró-das-pastagens/trigo', 'Diloboderus abderus', 'Coleoptera', 'Scarabaeidae', 'Principal', 'Larvas subterrâneas cortam raízes e plântulas em sistema de plantio direto causando reboleiras sem estande.', 'assets/pragas/coleoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),

-- SORGO (3 pragas)
('pulgao-amarelo-sorgo', 'sorgo', 'Pulgão-amarelo-do-sorgo', 'Melanaphis sacchari', 'Hemiptera', 'Aphididae', 'Chave', 'Explosão populacional na face abaxial das folhas com intensa excreção de mela, necrose foliar e acamamento.', 'assets/pragas/hemiptera.svg', '["Ninfa 1","Ninfa 2","Ninfa 3","Ninfa 4","Adulto"]'::jsonb),
('mosca-do-sorgo', 'sorgo', 'Mosca-do-sorgo', 'Stenodiplosis sorghicola', 'Diptera', 'Cecidomyiidae', 'Chave', 'Larvas se alimentam do ovário das espiguetas durante a antese impedindo a formação da cariopse (panícula chocha).', 'assets/pragas/diptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Pupa","Adulto"]'::jsonb),
('lagarta-militar-sorgo', 'sorgo', 'Lagarta-do-cartucho no Sorgo', 'Spodoptera frugiperda', 'Lepidoptera', 'Noctuidae', 'Principal', 'Ataca o cartucho foliar e panículas em emissão reduzindo severamente o acúmulo de matéria seca.', 'assets/pragas/lepidoptera.svg', '["Ovo","Larva L1","Larva L2","Larva L3","Larva L4","Pupa","Adulto"]'::jsonb);

-- ============================================================================
-- 8. CARGA INICIAL: 3 CENÁRIOS ANALÍTICOS COMPLETOS (TALHÕES + AMOSTRAS + CONTAGENS)
-- ============================================================================

INSERT INTO cenarios_analiticos (id, nome, criado_por, usuario_id, cultura_id, praga_id, observacoes, usar_100rx_planilha, criado_em) VALUES
(
    'cenario-soja-percevejo',
    'Monitoramento Safra 2026/27 — Fazenda Fontes do Saber (UniRV)',
    'Eng. Agr. Dr. Sergio Souza Novak',
    1,
    'soja',
    'percevejo-marrom',
    'Monitoramento de coortes de Euschistus heros em 10 talhões georreferenciados na Fazenda Fontes do Saber e estações parceiras da UniRV.',
    FALSE,
    '2026-10-10 08:30:00-03'
),
(
    'cenario-milho-cartucho',
    'Ensaio Safrinha Milho — Área Experimental CTC / UniRV',
    'Equipe MIP — Agronomia UniRV',
    2,
    'milho',
    'lagarta-do-cartucho',
    'Acompanhamento de mortalidade natural de Spodoptera frugiperda em híbrido convencional no Centro Tecnológico COMIGO.',
    FALSE,
    '2026-10-15 14:15:00-03'
),
(
    'cenario-algodao-bicudo',
    'Dinâmica Populacional em Algodoeiro — Pós-Graduação Área 1',
    'Lab. Entomologia Agrícola — PPGPV',
    3,
    'algodao',
    'bicudo-do-algodoeiro',
    'Avaliação de mortalidade de Anthonomus grandis por estágio em parcelas experimentais do DARV e Vale do Rio Verdão.',
    FALSE,
    '2026-10-20 10:20:00-03'
);

-- Fases do Cenário 1 (Soja / Percevejo-marrom - 6 fases)
INSERT INTO cenario_fases (cenario_id, ordem_fase, nome_fase) VALUES
('cenario-soja-percevejo', 0, 'Ovo (Ov)'),
('cenario-soja-percevejo', 1, 'Ninfa 1 (N1)'),
('cenario-soja-percevejo', 2, 'Ninfa 2 (N2)'),
('cenario-soja-percevejo', 3, 'Ninfa 3 (N3)'),
('cenario-soja-percevejo', 4, 'Ninfa 4 (N4)'),
('cenario-soja-percevejo', 5, 'Adulto (Ad)');

-- Fases do Cenário 2 (Milho / Lagarta-do-cartucho - 7 fases)
INSERT INTO cenario_fases (cenario_id, ordem_fase, nome_fase) VALUES
('cenario-milho-cartucho', 0, 'Ovo'),
('cenario-milho-cartucho', 1, 'Larva L1'),
('cenario-milho-cartucho', 2, 'Larva L2'),
('cenario-milho-cartucho', 3, 'Larva L3'),
('cenario-milho-cartucho', 4, 'Larva L4'),
('cenario-milho-cartucho', 5, 'Pupa'),
('cenario-milho-cartucho', 6, 'Adulto');

-- Fases do Cenário 3 (Algodão / Bicudo - 6 fases)
INSERT INTO cenario_fases (cenario_id, ordem_fase, nome_fase) VALUES
('cenario-algodao-bicudo', 0, 'Ovo'),
('cenario-algodao-bicudo', 1, 'Larva L1'),
('cenario-algodao-bicudo', 2, 'Larva L2'),
('cenario-algodao-bicudo', 3, 'Larva L3'),
('cenario-algodao-bicudo', 4, 'Pupa'),
('cenario-algodao-bicudo', 5, 'Adulto');

-- Popula talhões, amostras georreferenciadas e contagens realistas para os 3 cenários
DO $$
DECLARE
    v_talhao_id INT;
    v_num INT;
    v_am INT;
    v_fase INT;
    v_area_id VARCHAR(64);
    v_lat_base DOUBLE PRECISION;
    v_lng_base DOUBLE PRECISION;
    v_lat_t DOUBLE PRECISION;
    v_lng_t DOUBLE PRECISION;
    v_areas VARCHAR(64)[] := ARRAY['fontes-do-saber', 'ctc-comigo', 'darv-br060', 'vale-rio-verdao'];
    v_lats DOUBLE PRECISION[] := ARRAY[-17.7865, -17.7625, -17.8280, -17.5950];
    v_lngs DOUBLE PRECISION[] := ARRAY[-50.9620, -51.0335, -50.8890, -51.1150];
    v_idx_area INT;
    v_base_count INT;
    v_row_vals INT[];
BEGIN
    -- =========================================================================
    -- CENÁRIO 1: 10 Talhões x 10 Amostras x 6 Fases (Soja / Percevejo-marrom)
    -- Mortalidade mais variável e crítica no estágio Ovo (Ov) e Ninfa 3 (N3)
    -- =========================================================================
    FOR v_num IN 1..10 LOOP
        v_idx_area := ((v_num - 1) % 4) + 1;
        v_area_id := v_areas[v_idx_area];
        v_lat_base := v_lats[v_idx_area];
        v_lng_base := v_lngs[v_idx_area];
        v_lat_t := v_lat_base + (((v_num - 1) / 4)::INT - 0.5) * 0.0022;
        v_lng_t := v_lng_base + ((v_num % 2) - 0.5) * 0.0024;

        INSERT INTO talhoes (cenario_id, area_experimental_id, numero_talhao, nome_talhao, lat_centro, lng_centro)
        VALUES ('cenario-soja-percevejo', v_area_id, v_num, 'Talhão ' || v_num, v_lat_t, v_lng_t)
        RETURNING id INTO v_talhao_id;

        -- Totais decrescentes realistas por estágio (variando entre talhões para gerar Ktotal significativo)
        -- Valores por amostra: 10 amostras
        FOR v_am IN 0..9 LOOP
            INSERT INTO amostras_coleta (talhao_id, indice_amostra, codigo_amostra, latitude, longitude)
            VALUES (
                v_talhao_id,
                v_am,
                'A' || (v_am + 1),
                v_lat_t + ((v_am / 5)::INT - 0.5) * 0.0007 + ((v_am % 2) - 0.5) * 0.00015,
                v_lng_t + ((v_am % 5) - 2.0) * 0.00045
            );

            -- Contagens por fase (0..5) com decaimento garantido L_x > L_{x+1}
            v_row_vals := ARRAY[
                8 + ((v_num * 3 + v_am) % 6),       -- Ovo: ~8..13 por amostra (~100-120/talhão)
                5 + ((v_num + v_am) % 3),           -- N1:  ~5..7
                4 + ((v_num + v_am) % 3),           -- N2:  ~4..6 (ajustado abaixo para nunca exceder N1)
                3 + ((v_num + v_am) % 2),           -- N3
                2 + ((v_am) % 2),                   -- N4
                1 + ((v_num + v_am) % 2)            -- Adulto
            ];

            -- Garante monotonicidade na amostra e forte variabilidade no Ovo entre talhões
            IF v_num IN (2, 5, 8, 10) THEN
                v_row_vals[1] := v_row_vals[1] + 5;
            ELSIF v_num IN (3, 7) THEN
                v_row_vals[1] := v_row_vals[1] - 2;
            END IF;

            IF v_row_vals[2] >= v_row_vals[1] THEN v_row_vals[2] := GREATEST(1, v_row_vals[1] - 2); END IF;
            IF v_row_vals[3] >= v_row_vals[2] THEN v_row_vals[3] := GREATEST(1, v_row_vals[2] - 1); END IF;
            IF v_row_vals[4] > v_row_vals[3] THEN v_row_vals[4] := v_row_vals[3]; END IF;
            IF v_row_vals[5] > v_row_vals[4] THEN v_row_vals[5] := v_row_vals[4]; END IF;
            IF v_row_vals[6] > v_row_vals[5] THEN v_row_vals[6] := GREATEST(1, v_row_vals[5] - 1); END IF;

            FOR v_fase IN 0..5 LOOP
                INSERT INTO contagens_fase (talhao_id, ordem_fase, indice_amostra, quantidade_individuos)
                VALUES (v_talhao_id, v_fase, v_am, v_row_vals[v_fase + 1]);
            END LOOP;
        END LOOP;
    END LOOP;

    -- =========================================================================
    -- CENÁRIO 2: 6 Talhões x 8 Amostras x 7 Fases (Milho / Lagarta-do-cartucho)
    -- =========================================================================
    FOR v_num IN 1..6 LOOP
        v_idx_area := ((v_num) % 4) + 1;
        v_area_id := v_areas[v_idx_area];
        v_lat_t := v_lats[v_idx_area] + ((v_num - 3) * 0.0008);
        v_lng_t := v_lngs[v_idx_area] + ((v_num % 3 - 1) * 0.0011);

        INSERT INTO talhoes (cenario_id, area_experimental_id, numero_talhao, nome_talhao, lat_centro, lng_centro)
        VALUES ('cenario-milho-cartucho', v_area_id, v_num, 'Talhão ' || v_num, v_lat_t, v_lng_t)
        RETURNING id INTO v_talhao_id;

        FOR v_am IN 0..7 LOOP
            INSERT INTO amostras_coleta (talhao_id, indice_amostra, codigo_amostra, latitude, longitude)
            VALUES (
                v_talhao_id,
                v_am,
                'A' || (v_am + 1),
                v_lat_t + ((v_am / 4)::INT - 0.5) * 0.0006,
                v_lng_t + ((v_am % 4) - 1.5) * 0.0004
            );

            v_base_count := 14 + ((v_num * 2 + v_am) % 5);
            v_row_vals := ARRAY[
                v_base_count,
                GREATEST(1, v_base_count - 3 - (v_num % 2)),
                GREATEST(1, v_base_count - 5 - (v_num % 3)),
                GREATEST(1, v_base_count - 7 - (v_num % 2)),
                GREATEST(1, v_base_count - 9),
                GREATEST(1, v_base_count - 11),
                GREATEST(1, v_base_count - 12)
            ];

            FOR v_fase IN 0..6 LOOP
                INSERT INTO contagens_fase (talhao_id, ordem_fase, indice_amostra, quantidade_individuos)
                VALUES (v_talhao_id, v_fase, v_am, v_row_vals[v_fase + 1]);
            END LOOP;
        END LOOP;
    END LOOP;

    -- =========================================================================
    -- CENÁRIO 3: 5 Talhões x 10 Amostras x 6 Fases (Algodão / Bicudo)
    -- =========================================================================
    FOR v_num IN 1..5 LOOP
        v_idx_area := ((v_num + 1) % 4) + 1;
        v_area_id := v_areas[v_idx_area];
        v_lat_t := v_lats[v_idx_area] + ((v_num - 2.5) * 0.0007);
        v_lng_t := v_lngs[v_idx_area] + ((v_num % 2 - 0.5) * 0.0012);

        INSERT INTO talhoes (cenario_id, area_experimental_id, numero_talhao, nome_talhao, lat_centro, lng_centro)
        VALUES ('cenario-algodao-bicudo', v_area_id, v_num, 'Talhão ' || v_num, v_lat_t, v_lng_t)
        RETURNING id INTO v_talhao_id;

        FOR v_am IN 0..9 LOOP
            INSERT INTO amostras_coleta (talhao_id, indice_amostra, codigo_amostra, latitude, longitude)
            VALUES (
                v_talhao_id,
                v_am,
                'A' || (v_am + 1),
                v_lat_t + ((v_am / 5)::INT - 0.5) * 0.0006,
                v_lng_t + ((v_am % 5) - 2.0) * 0.0004
            );

            v_base_count := 11 + ((v_num + v_am) % 4);
            v_row_vals := ARRAY[
                v_base_count,
                GREATEST(1, v_base_count - 2),
                GREATEST(1, v_base_count - 4 - (v_num % 2)),
                GREATEST(1, v_base_count - 6 - (v_num % 3)),
                GREATEST(1, v_base_count - 8),
                GREATEST(1, v_base_count - 9)
            ];

            FOR v_fase IN 0..5 LOOP
                INSERT INTO contagens_fase (talhao_id, ordem_fase, indice_amostra, quantidade_individuos)
                VALUES (v_talhao_id, v_fase, v_am, v_row_vals[v_fase + 1]);
            END LOOP;
        END LOOP;
    END LOOP;
END $$;
