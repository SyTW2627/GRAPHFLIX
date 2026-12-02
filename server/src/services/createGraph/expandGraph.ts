import type { Pelicula, Relacion } from "./type-model";
import { MovieRepository } from "../../modules/movies/MovieRepository";
import { MovieService } from "../../modules/movies/MovieService";

const movieService = new MovieService(new MovieRepository());

const PROFUNDIDAD_MAXIMA = 3;

// Máximo de vecinos por nodo de la frontera en cada nivel (nivel 1, 2, 3...).
// Decrece con la profundidad para que el grafo no explote: con [4, 2, 1]
// salen como mucho ~21 nodos por favorita en vez de ~85.
const VECINOS_POR_NIVEL = [4, 2, 1];

// Tope global de películas recomendadas (sin contar las favoritas).
// Se llena en orden de nivel y de puntuación, así que se quedan las mejores.
const MAX_RECOMENDADAS = 150;

export async function expandirGrafo(peliculasSemilla: Pelicula[]) {
    const idsSemilla = [...new Set(peliculasSemilla.map(p => Number(p.id_obra)))];
    const setSemilla = new Set(idsSemilla);
    const maxNodos = idsSemilla.length + MAX_RECOMENDADAS;
    const visitados = new Set<number>(idsSemilla);
    const relacionesVisitadas = new Set<string>();
    const idsPorNivel = new Map<number, number[]>([[0, idsSemilla]]);
    const relacionesTotales: Relacion[] = [];

    // NUEVO: nivel en el que se descubrió cada película
    const nivelPorId = new Map<number, number>(idsSemilla.map(id => [id, 0]));

    let fronteraActual = idsSemilla;

    for (let nivel = 1; nivel <= PROFUNDIDAD_MAXIMA && fronteraActual.length > 0; nivel++) {
        const fronteraSet = new Set(fronteraActual);
        const conteoPorObra = new Map<number, number>();
        const nuevosIdsNivel: number[] = [];
        const maxVecinos = VECINOS_POR_NIVEL[nivel - 1] ?? 1;

        // Se buscan todas las relaciones de las peliculas de la frontera y se ordenan por puntuacion de forma descentente
        const relacionesNivel = await movieService.findSimilarityRelations(fronteraActual);
        const relacionesOrdenadas = [...relacionesNivel].sort(
            (a, b) => Number(b.puntuacion ?? 0) - Number(a.puntuacion ?? 0)
        );

        for (const r of relacionesOrdenadas) {
            // Se cogen el origen y destino de las relaciones
            const origen = Number(r.obra_origen_id);
            const destino = Number(r.obra_destino_id);

            // NUEVO: descartar aristas que saltan niveles (solo se permiten
            // aristas entre niveles consecutivos o dentro del mismo nivel)
            const nOrigen = nivelPorId.get(origen);
            const nDestino = nivelPorId.get(destino);
            if ((nOrigen !== undefined && nOrigen < nivel - 1) ||
                (nDestino !== undefined && nDestino < nivel - 1)) continue;

            // Se suman la cantidad de vecinos por obra 
            const cOrigen = conteoPorObra.get(origen) ?? 0;
            const cDestino = conteoPorObra.get(destino) ?? 0;

            // Si las obras no están en el frontera set o ya hay demasiados nodos vecinos no lo coge y sigue
            const aplicaOrigen = fronteraSet.has(origen) && cOrigen < maxVecinos;
            const aplicaDestino = fronteraSet.has(destino) && cDestino < maxVecinos;

            if (!aplicaOrigen && !aplicaDestino) continue;

            // Tope global: si esta relación añadiría películas nuevas por encima
            // del límite, se descarta (las relaciones entre nodos ya presentes sí se admiten)
            const nuevos = (visitados.has(origen) ? 0 : 1) + (visitados.has(destino) ? 0 : 1);
            if (visitados.size + nuevos > maxNodos) continue;

            // Se actualiza el conteo por obra
            if (aplicaOrigen) conteoPorObra.set(origen, cOrigen + 1);
            if (aplicaDestino) conteoPorObra.set(destino, cDestino + 1);

            // Toma siempre la relacion de origen: menor, destino: mayor
            const clave = origen < destino ? `${origen}-${destino}` : `${destino}-${origen}`;
            // Se añade la relacion a relacionesVisitadas
            if (!relacionesVisitadas.has(clave)) {
                relacionesVisitadas.add(clave);
                relacionesTotales.push({ obra_origen_id: origen, obra_destino_id: destino, puntuacion: r.puntuacion ?? 0 });
            }

            // Se comprueba si origen y destino están en visitados y si no están se añaden y se añaden a nuevosIdsNivel
            if (!visitados.has(origen)) {
                visitados.add(origen);
                nuevosIdsNivel.push(origen);
                nivelPorId.set(origen, nivel); // NUEVO
            }
            if (!visitados.has(destino)) {
                visitados.add(destino);
                nuevosIdsNivel.push(destino);
                nivelPorId.set(destino, nivel); // NUEVO
            }
        }

        // Se guardan todos los nuevos ids que se consiguieron en las similitudes y se crea una nueva frontera con ellos
        idsPorNivel.set(nivel, nuevosIdsNivel);
        fronteraActual = nuevosIdsNivel;
    }

    // Se quitan las peliculas que estaban en favoritas del const con el filtro
    const idsRecomendados = [...visitados].filter(id => !setSemilla.has(id));
    const peliculasRecomendadas = ( idsRecomendados.length > 0 ? 
                                    await movieService.findMovies(idsRecomendados): []
    ) as unknown as Pelicula[];

    return { idsSemilla, idsPorNivel, relacionesTotales, peliculasRecomendadas};
}