export interface MovieDetail {
    id_obra: number;
    titulo: string;
    ano_publicacion: number | null;
    descripcion: string | null;
    imagen_url: string | null;
    rating: number | null;
    generos: string[];
    directores: string[];
    reparto: string[];
    sagas: string[];
    peliculas_saga: SagaMovie[];
    peliculas_similares: SimilarMovie[];
}

export interface SagaMovie {
    id_obra: number;
    titulo: string;
    ano_publicacion: number | null;
    imagen_url: string | null;
}

export interface SimilarMovie {
    id_obra: number;
    titulo: string;
    ano_publicacion: number | null;
    imagen_url: string | null;
    puntuacion: number;
}

const API_URL = import.meta.env.VITE_API_URL;

export interface MovieResult{
    id_obra: number;
    titulo: string;
    ano_publicacion: number | null;
    imagen_url: string | null;
}

export interface SearchParams {
    q?: string;
    genre?: string;
    director?: string;
    actor?: string;
    year?: string;
    from?: string;
    to?: string;
}

// get /movies/search
export async function searchMovies(params: SearchParams, signal?: AbortSignal): Promise<MovieResult[]> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value && value.trim() !== "") query.set(key, value.trim());
    }

    const response = await fetch(`${API_URL}/movies/search?${query.toString()}`, { signal });
    const result = await response.json().catch(() => ({}));

    if (!response.ok) throw new Error(result.message || "Error al buscar películas");

    return result as MovieResult[];
}

export async function getPopularMovies(limit = 12): Promise<MovieResult[]> {
    const response = await fetch(
        `${API_URL}/movies/popular?limit=${limit}`
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(result.message || "Error al obtener películas populares");
    }

    return result as MovieResult[];
}

// get /movies/:id_obra
export async function getMovieById(idObra: number, signal?: AbortSignal): Promise<MovieDetail> {
    const response = await fetch(`${API_URL}/movies/${idObra}`, { signal, credentials: "include" });
    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(result.error?.message || result.message || "Error al cargar la película");
    }
    return result as MovieDetail;
}