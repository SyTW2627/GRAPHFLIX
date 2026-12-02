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