import { sql } from "../db/db";

const OLLAMA_URL = "http://localhost:11434";
const OLLAMA_MODEL = "qwen3-embedding:8b";
const DIMENSIONES = 2048;

interface RespuestaEmbedding {
    embeddings?: number[][];
    error?: string;
}

async function generarEmbedding(texto: string): Promise<number[]> {
    const response = await fetch(`${OLLAMA_URL}/api/embed`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            input: texto,
            dimensions: DIMENSIONES,
            truncate: true,
            keep_alive: "10m",
        }),
        signal: AbortSignal.timeout(300000),
    });

    const resultado = await response.json() as RespuestaEmbedding;

    if (!response.ok) {
        throw new Error(
            `Error de Ollama: ${resultado.error ?? response.statusText}`
        );
    }

    const embedding = resultado.embeddings?.[0];

    if (!embedding) {
        throw new Error("Ollama no devolvió ningún embedding");
    }

    if (embedding.length !== DIMENSIONES) {
        throw new Error(
            `Dimensiones incorrectas: ${embedding.length}. Esperadas: ${DIMENSIONES}`
        );
    }

    if (!embedding.every(Number.isFinite)) {
        throw new Error("El embedding contiene valores no válidos");
    }

    return embedding;
}

async function main() {
    try {
        console.log("Buscando obras pendientes de embedding...");

        // Solo seleccionamos obras que tengan descripción
        // y que todavía no tengan un embedding almacenado.
        const obras = await sql`
            SELECT
                o.id_obra,
                o.titulo,
                o.ano_publicacion,
                o.descripcion
            FROM obra o
            WHERE o.descripcion IS NOT NULL
              AND btrim(o.descripcion) <> ''
              AND NOT EXISTS (
                  SELECT 1
                  FROM embedding_obra e
                  WHERE e.id_obra = o.id_obra
              )
            ORDER BY o.id_obra
        `;

        const total = obras.length;

        console.log(`Obras pendientes: ${total}`);

        if (total === 0) {
            console.log("Todas las obras ya tienen embedding.");
            return;
        }

        let procesadas = 0;

        for (const obra of obras) {
            // Construimos un texto uniforme para todas las películas.
            const texto = [
                `Título: ${obra.titulo}`,
                obra.ano_publicacion
                    ? `Año: ${obra.ano_publicacion}`
                    : null,
                `Sinopsis: ${obra.descripcion}`,
            ]
                .filter(Boolean)
                .join("\n");

            // Generamos el embedding con Ollama.
            const embedding = await generarEmbedding(texto);

            // pgvector acepta el vector en formato textual.
            const vector = `[${embedding.join(",")}]`;

            // Insertamos inmediatamente para poder reanudar
            // el proceso si se interrumpe.
            await sql`
                INSERT INTO embedding_obra (id_obra, embedding)
                VALUES (${obra.id_obra}, ${vector}::vector)
                ON CONFLICT (id_obra) DO NOTHING
            `;

            procesadas++;

            if (procesadas % 25 === 0 || procesadas === total) {
                console.log(
                    `${procesadas}/${total} embeddings generados`
                );
            }
        }

        console.log("Generación de embeddings completada.");

    } catch (error) {
        console.error("Error durante la generación de embeddings:", error);
        process.exitCode = 1;
    } finally {
        await sql.end();
    }
}

await main();
