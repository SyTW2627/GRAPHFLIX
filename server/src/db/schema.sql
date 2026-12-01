CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS usuario (
    id_usuario SERIAL PRIMARY KEY,
    nombre_usuario VARCHAR(50) NOT NULL UNIQUE,
    correo VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    onboarding_completado BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS obra (
    id_obra SERIAL PRIMARY KEY,
    titulo VARCHAR(255) NOT NULL,
    ano_publicacion INTEGER,
    descripcion TEXT,
    imagen_url TEXT
);

CREATE TABLE IF NOT EXISTS persona (
    id_persona SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS mapa (
    id_mapa SERIAL PRIMARY KEY,
    tipo_mapa VARCHAR(50),
    nombre_mapa VARCHAR(100),
    id_usuario INTEGER NOT NULL,
    CONSTRAINT fk_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario(id_usuario) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS favorita (
    id_usuario INTEGER NOT NULL,
    id_obra INTEGER NOT NULL,
    PRIMARY KEY (id_usuario, id_obra),
    CONSTRAINT fk_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario(id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_obra FOREIGN KEY (id_obra)
        REFERENCES obra(id_obra) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS nodo (
    id_nodo SERIAL PRIMARY KEY,
    pos_x DOUBLE PRECISION,
    pos_y DOUBLE PRECISION,
    id_mapa INTEGER NOT NULL,
    id_obra INTEGER NOT NULL,
    CONSTRAINT fk_mapa FOREIGN KEY (id_mapa)
        REFERENCES mapa(id_mapa) ON DELETE CASCADE,
    CONSTRAINT fk_obra FOREIGN KEY (id_obra)
        REFERENCES obra(id_obra) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS arista (
    nodo_origen INTEGER NOT NULL,
    nodo_destino INTEGER NOT NULL,
    PRIMARY KEY (nodo_origen, nodo_destino),
    CONSTRAINT fk_nodo_origen FOREIGN KEY (nodo_origen)
        REFERENCES nodo(id_nodo) ON DELETE CASCADE,
    CONSTRAINT fk_nodo_destino FOREIGN KEY  (nodo_destino)
        REFERENCES nodo(id_nodo) ON DELETE CASCADE,
    CONSTRAINT check_nodos CHECK (nodo_destino > nodo_origen)
);

CREATE TABLE IF NOT EXISTS saga (
    id_saga SERIAL PRIMARY KEY,
    nombre VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS genero (
    id_genero SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL
);

-- TABLAS INTERMEDIAS

CREATE TABLE IF NOT EXISTS genero_obra (
    id_genero INTEGER NOT NULL,
    id_obra INTEGER NOT NULL,
    PRIMARY KEY (id_genero, id_obra),
    CONSTRAINT fk_genero FOREIGN KEY (id_genero)
        REFERENCES genero(id_genero) ON DELETE CASCADE,
    CONSTRAINT fk_obra FOREIGN KEY (id_obra) 
        REFERENCES obra(id_obra) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS persona_obra (
    id_persona INTEGER NOT NULL,
    id_obra INTEGER NOT NULL,
    tipo VARCHAR(50) NOT NULL,
    PRIMARY KEY (id_persona, id_obra, tipo),
    CONSTRAINT fk_persona FOREIGN KEY (id_persona)
        REFERENCES persona(id_persona) ON DELETE CASCADE,
    CONSTRAINT fk_obra FOREIGN KEY (id_obra)
        REFERENCES obra(id_obra) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS saga_obra (
    id_saga INTEGER NOT NULL,
    id_obra INTEGER NOT NULL,
    PRIMARY KEY (id_saga, id_obra),
    CONSTRAINT fk_saga FOREIGN KEY (id_saga)
        REFERENCES saga(id_saga) ON DELETE CASCADE,
    CONSTRAINT fk_obra FOREIGN KEY (id_obra)
        REFERENCES obra(id_obra) ON DELETE CASCADE
);

-- TABLA JACCARD
CREATE TABLE IF NOT EXISTS similitud_obra (
    obra_origen_id INTEGER NOT NULL,
    obra_destino_id INTEGER NOT NULL,
    puntuacion DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (obra_origen_id, obra_destino_id),
    CONSTRAINT fk_obra_origen FOREIGN KEY (obra_origen_id) 
        REFERENCES obra(id_obra) ON DELETE CASCADE,
    CONSTRAINT fk_obra_destino FOREIGN KEY (obra_destino_id) 
        REFERENCES obra(id_obra) ON DELETE CASCADE
);

CREATE TABLE embedding_obra (
    id_obra INTEGER PRIMARY KEY
        REFERENCES obra(id_obra) ON DELETE CASCADE,
    embedding VECTOR(2048) NOT NULL
);

CREATE TABLE similitud_hibrida (
    obra_origen_id  INTEGER NOT NULL REFERENCES obra(id_obra) ON DELETE CASCADE,
    obra_destino_id INTEGER NOT NULL REFERENCES obra(id_obra) ON DELETE CASCADE,
    puntuacion      REAL    NOT NULL,
    PRIMARY KEY (obra_origen_id, obra_destino_id)
);

CREATE INDEX IF NOT EXISTS idx_genero_obra_id_obra
ON genero_obra (id_obra);

CREATE INDEX IF NOT EXISTS idx_persona_obra_id_obra
ON persona_obra (id_obra);

CREATE INDEX IF NOT EXISTS idx_saga_obra_id_obra
ON saga_obra (id_obra);

CREATE INDEX IF NOT EXISTS idx_nodo_id_mapa
ON nodo (id_mapa);

CREATE INDEX idx_similitud_destino
ON similitud_obra (obra_destino_id);
