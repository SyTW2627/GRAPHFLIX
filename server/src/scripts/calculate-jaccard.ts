

import { sql } from '../db/db';
import { MovieRepository } from '../modules/movies/MovieRepository';
import { MovieService } from '../modules/movies/MovieService';

interface SimilitudObra {
    obra_origen_id: number;
    obra_destino_id: number;
    puntuacion: number;
}

/* ------------------------------ Configuración ------------------------------ */

// Pesos de cada categoría del Jaccard (si falta una, el resto se renormaliza)
const PESOS = {
    generos: 0.50,
    directores: 0.20,
    reparto: 0.30,
} as const;

type Categoria = keyof typeof PESOS;
const CATEGORIAS = Object.keys(PESOS) as Categoria[];

// Mezcla final: contenido semántico (embeddings) vs. metadatos (Jaccard)
const PESO_COSENO = 0.60;
const PESO_JACCARD = 0.40;

// Los embeddings suelen dar cosenos "comprimidos" (p.ej. 0.3-0.9 incluso en pelis sin relación).
// Todo lo que esté por debajo de este piso cuenta como 0 y el resto se reescala a [0, 1].
// Ajústalo mirando la distribución real (ver log al final del script).
const COSENO_PISO = 0.30;

const DIM_EMBEDDING = 2048;

const VECINAS_POR_PELICULA = 30;
const CANDIDATAS_POR_PELICULA = VECINAS_POR_PELICULA * 4;
const MAX_MISMA_SAGA = 2;
const PUNTUACION_MINIMA = 0.05;
const TAM_LOTE = 5000;

const movieRepository = new MovieRepository();
const movieService = new MovieService(movieRepository);

/* --------------------------------- Tipos ----------------------------------- */

interface ConjuntoPonderado {
    items: Map<string, number>;
    total: number;
}

type Pelicula = Record<Categoria, ConjuntoPonderado> & {
    id: number;
    sagas: Set<string>;
    /** Posición de su embedding en el buffer plano, o -1 si no tiene */
    posEmbedding: number;
};

interface Candidata {
    indice: number;
    puntuacion: number;
}

/* ------------------------------- Similitud --------------------------------- */

function jaccardPonderado(a: ConjuntoPonderado, b: ConjuntoPonderado): number | null {
    if (a.items.size === 0 || b.items.size === 0) return null;

    const [pequeno, grande] = a.items.size <= b.items.size ? [a, b] : [b, a];

    let interseccion = 0;
    for (const [elemento, peso] of pequeno.items) {
        if (grande.items.has(elemento)) interseccion += peso;
    }

    const union = a.total + b.total - interseccion;
    return union > 0 ? interseccion / union : null;
    for (const [elemento, peso] of pequeno.items) {
        if (grande.items.has(elemento)) interseccion += peso;
    }

    const union = a.total + b.total - interseccion;
    return union > 0 ? interseccion / union : null;
}

/** Media ponderada de las categorías disponibles (Jaccard por metadatos). */
function calcularJaccard(a: Pelicula, b: Pelicula): number | null {
    let suma = 0;
    let pesoTotal = 0;

    for (const categoria of CATEGORIAS) {
        const jaccard = jaccardPonderado(a[categoria], b[categoria]);
        if (jaccard !== null) {
            suma += jaccard * PESOS[categoria];
            pesoTotal += PESOS[categoria];
        }
    }

    return pesoTotal === 0 ? null : suma / pesoTotal;
}

/**
 * Coseno entre dos embeddings ya normalizados (L2 = 1) => producto escalar.
 * Los vectores viven en un único Float32Array plano para ir rápido.
 */
function calcularCoseno(emb: Float32Array, posA: number, posB: number): number | null {
    if (posA < 0 || posB < 0) return null;

    const ia = posA * DIM_EMBEDDING;
    const ib = posB * DIM_EMBEDDING;

    let dot = 0;
    for (let k = 0; k < DIM_EMBEDDING; k++) dot += emb[ia + k]! * emb[ib + k]!;
    return dot;
}

/** Reescala el coseno crudo a [0, 1] descartando el "ruido de fondo". */
function reescalarCoseno(coseno: number): number {
    const x = (coseno - COSENO_PISO) / (1 - COSENO_PISO);
    return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Combina coseno y Jaccard; si falta uno, se usa solo el otro (renormalizando). */
function combinar(coseno: number | null, jaccard: number | null): number | null {
    let suma = 0;
    let pesoTotal = 0;

    if (coseno !== null) {
        suma += reescalarCoseno(coseno) * PESO_COSENO;
        pesoTotal += PESO_COSENO;
    }
    if (jaccard !== null) {
        suma += jaccard * PESO_JACCARD;
        pesoTotal += PESO_JACCARD;
    }

    return pesoTotal === 0 ? null : suma / pesoTotal;
}

function comparteSaga(a: Pelicula, b: Pelicula): boolean {
    for (const saga of a.sagas) if (b.sagas.has(saga)) return true;
    return false;
}

function insertarOrdenada(lista: Candidata[], nueva: Candidata, max: number) {
    if (lista.length >= max && nueva.puntuacion <= lista[lista.length - 1]!.puntuacion) return;

    let posicion = lista.length;
    while (posicion > 0 && lista[posicion - 1]!.puntuacion < nueva.puntuacion) posicion--;

    lista.splice(posicion, 0, nueva);
    if (lista.length > max) lista.pop();
}

/* ----------------------------- Carga de datos ------------------------------ */

/**
 * Carga todos los embeddings en un único Float32Array (N * DIM), normalizados.
 * Se leen con cursor para no traer toda la tabla de golpe.
 * pgvector devuelve el vector como texto "[0.1,0.2,...]", que es JSON válido.
 */
async function cargarEmbeddings(): Promise<{ buffer: Float32Array; posiciones: Map<number, number> }> {
    const filasTotal = await sql<{ total: number }[]>`SELECT COUNT(*)::int AS total FROM embedding_obra`;
    const total = filasTotal[0]?.total ?? 0;

    const buffer = new Float32Array(total * DIM_EMBEDDING);
    const posiciones = new Map<number, number>();
    let pos = 0;

    await sql`
        SELECT id_obra, embedding::text AS embedding
        FROM embedding_obra
    `.cursor(500, async (filas: any[]) => {
        for (const fila of filas) {
            const vector: number[] = JSON.parse(fila.embedding);
            if (vector.length !== DIM_EMBEDDING) {
                throw new Error(`Obra ${fila.id_obra}: dimensión ${vector.length}, se esperaba ${DIM_EMBEDDING}`);
            }

            let norma = 0;
            for (let k = 0; k < DIM_EMBEDDING; k++) norma += vector[k]! * vector[k]!;
            norma = Math.sqrt(norma) || 1;

            const offset = pos * DIM_EMBEDDING;
            for (let k = 0; k < DIM_EMBEDDING; k++) buffer[offset + k] = vector[k]! / norma;

            posiciones.set(fila.id_obra, pos);
            pos++;
        }
    });

    return { buffer, posiciones };
}

async function cargarPeliculas(posicionesEmb: Map<number, number>): Promise<Pelicula[]> {
    const obras = await movieService.findAllIdMovies();
    const generos = await movieService.findGenres();
    const personas = await movieService.findPeople();
    const sagas = await movieService.findSagas();

    type Crudo = Record<Categoria, Set<string>> & { sagas: Set<string> };
    const crudos = new Map<number, Crudo>();

    for (const obra of obras) {
        crudos.set(obra.id_obra, {
            generos: new Set(), directores: new Set(), reparto: new Set(), sagas: new Set(),
        });
    }

    for (const fila of generos) crudos.get(fila.id_obra)?.generos.add(fila.feature);
    for (const fila of sagas) crudos.get(fila.id_obra)?.sagas.add(fila.feature);

    for (const fila of personas) {
        const crudo = crudos.get(fila.id_obra);
        if (!crudo) continue;

        const feature: string = fila.feature;
        const tipo = feature.slice(feature.lastIndexOf('_') + 1);

        if (tipo === 'director') crudo.directores.add(feature);
        else if (tipo === 'actor') crudo.reparto.add(feature);
    }

    const frecuencias = {} as Record<Categoria, Map<string, number>>;
    for (const categoria of CATEGORIAS) frecuencias[categoria] = new Map();

    for (const crudo of crudos.values()) {
        for (const categoria of CATEGORIAS) {
            for (const elemento of crudo[categoria]) {
                const mapa = frecuencias[categoria];
                mapa.set(elemento, (mapa.get(elemento) ?? 0) + 1);
            }
        }
    }

    const totalPeliculas = obras.length;

    return obras.map(obra => {
        const crudo = crudos.get(obra.id_obra)!;
        const pelicula = {
            id: obra.id_obra,
            sagas: crudo.sagas,
            posEmbedding: posicionesEmb.get(obra.id_obra) ?? -1,
        } as Pelicula;

        for (const categoria of CATEGORIAS) {
            const items = new Map<string, number>();
            let total = 0;

            for (const elemento of crudo[categoria]) {
                const peso = Math.log(totalPeliculas / frecuencias[categoria].get(elemento)!);
                items.set(elemento, peso);
                total += peso;
            }
            pelicula[categoria] = { items, total };
        }
        return pelicula;
    });
}

/* --------------------------------- Proceso --------------------------------- */

async function calculateSimilarity() {
    console.log("Calculando similitud híbrida (embeddings + Jaccard)...");

    try {
        console.log("Cargando embeddings...");
        const { buffer, posiciones } = await cargarEmbeddings();
        console.log(`Embeddings cargados: ${posiciones.size}`);

        const peliculas = await cargarPeliculas(posiciones);
        const sinEmbedding = peliculas.filter(p => p.posEmbedding < 0).length;
        console.log(`Películas encontradas: ${peliculas.length} (sin embedding: ${sinEmbedding})`);

        // 1. Comparar todas las parejas
        const candidatas: Candidata[][] = peliculas.map(() => []);

        // Muestra de cosenos crudos para ayudar a calibrar COSENO_PISO
        const muestraCosenos: number[] = [];
        const total = peliculas.length;
        const inicio = Date.now();

        for (let i = 0; i < total; i++) {
            const a = peliculas[i]!;

            for (let j = i + 1; j < total; j++) {
                const b = peliculas[j]!;

                const coseno = calcularCoseno(buffer, a.posEmbedding, b.posEmbedding);
                const jaccard = calcularJaccard(a, b);
                const puntuacion = combinar(coseno, jaccard);

                if (coseno !== null && Math.random() < 0.001) muestraCosenos.push(coseno);

                if (puntuacion === null || puntuacion < PUNTUACION_MINIMA) continue;

                insertarOrdenada(candidatas[i]!, { indice: j, puntuacion }, CANDIDATAS_POR_PELICULA);
                insertarOrdenada(candidatas[j]!, { indice: i, puntuacion }, CANDIDATAS_POR_PELICULA);
            }

            if (i % 200 === 0) {
                const seg = ((Date.now() - inicio) / 1000).toFixed(0);
                console.log(`Procesadas ${i} / ${total} películas (${seg}s)`);
            }
        }

        if (muestraCosenos.length > 0) {
            muestraCosenos.sort((x, y) => x - y);
            const pct = (p: number) => muestraCosenos[Math.floor(p * (muestraCosenos.length - 1))]!.toFixed(3);
            console.log(`Coseno crudo (muestra) p5=${pct(0.05)} p50=${pct(0.5)} p95=${pct(0.95)} p99=${pct(0.99)}`);
        }

        // 2. Elegir las K vecinas de cada película, limitando las de su misma saga
        const parejas = new Map<string, SimilitudObra>();

        for (let i = 0; i < peliculas.length; i++) {
            const origen = peliculas[i]!;
            let elegidas = 0;
            let mismaSaga = 0;

            for (const candidata of candidatas[i]!) {
                if (elegidas >= VECINAS_POR_PELICULA) break;

                const destino = peliculas[candidata.indice]!;

                if (comparteSaga(origen, destino)) {
                    if (mismaSaga >= MAX_MISMA_SAGA) continue;
                    mismaSaga++;
                }
                elegidas++;

                // Una misma pareja puede salir en la lista de las dos películas: se guarda una vez
                const menor = Math.min(origen.id, destino.id);
                const mayor = Math.max(origen.id, destino.id);
                parejas.set(`${menor}-${mayor}`, {
                    obra_origen_id: menor,
                    obra_destino_id: mayor,
                    puntuacion: candidata.puntuacion,
                });
            }
        }

        const resultados = [...parejas.values()];

        // 3. Guardar en similitud_obra. Se borra justo antes de insertar, con todo ya calculado,
        //    para no dejar la tabla vacía si el cálculo falla.
        await movieService.deleteSimilitudObra();

        for (let i = 0; i < resultados.length; i += TAM_LOTE) {
            const lote = resultados.slice(i, i + TAM_LOTE);
            await movieService.insertByBatchInSimilitudObra(lote);
            console.log(`Guardadas ${Math.min(i + TAM_LOTE, resultados.length)} / ${resultados.length}`);
            console.log(`Guardadas ${Math.min(i + TAM_LOTE, resultados.length)} / ${resultados.length}`);
        }

        console.log("--------------------------------");
        console.log("Cálculo de similitud terminado.");
        console.log(`Películas analizadas: ${peliculas.length}`);
        console.log(`Películas analizadas: ${peliculas.length}`);
        console.log(`Relaciones guardadas: ${resultados.length}`);
        console.log("--------------------------------");

    } catch (error) {
        console.error("Error calculando similitudes:", error);
        process.exitCode = 1;
    } finally {
        await sql.end();
    }
}

calculateSimilarity();