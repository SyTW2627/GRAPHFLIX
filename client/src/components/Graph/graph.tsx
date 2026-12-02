
import { useEffect, useRef, useMemo } from "react";
import { Network, type Edge, type Node, type Options } from "vis-network";
import { DataSet } from "vis-data";
import type { GraphEdge, GraphNode } from "../../services/graph.service";
import logo from "../../assets/logo-graphflix.png";
import "./graph.css";

interface GraphProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  onSelectMovie?: (idObra: number) => void;
  hoveredMovieId?: number | null;
}

// nodo central
const CENTRAL_ID = 0;

// imagen de respaldo
const PLACEHOLDER = "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">' +
      '<rect width="100" height="100" fill="#e4e1ee"/>' +
      '<text x="50" y="62" font-size="44" text-anchor="middle" fill="#8a85a3">?</text>' +
      "</svg>"
  );

// tamaño de cada nodo
const ROOT_SIZE = 50;
const SHRINK = 0.80;
const MIN_SIZE = 20;

function sizeForLevel(nivel: number): number {
  return Math.max(MIN_SIZE, Math.round(ROOT_SIZE * SHRINK ** Math.max(nivel, 0)));
}

// Convierte un nodo del servidor en un nodo de vis-network
function toVisNode(n: GraphNode): Node {
  if (n.id_nodo === CENTRAL_ID) {
    return {
      id: CENTRAL_ID,
      shape: "image",
      image: logo,
      brokenImage: PLACEHOLDER,
      size: 40,
      x: n.pos_x,
      y: n.pos_y,
      borderWidth: 0,
      shapeProperties: { useBorderWithImage: false }
    };
  }

  const titulo = n.titulo ?? "Sin título";
  const esFavorita = n.nivel === 0;

  return {
    id: n.id_nodo,
    title: n.ano_publicacion ? `${titulo} (${n.ano_publicacion})` : titulo,
    shape: "image",
    image: n.imagen_url ?? PLACEHOLDER,
    brokenImage: PLACEHOLDER,
    size: sizeForLevel(n.nivel),
    borderWidth: 2,
    x: n.pos_x,
    y: n.pos_y,
    color: {
      border: esFavorita ? "#6d3fd9" : "#cac9e6",
      highlight: { border: "#6d3fd9" },
      hover: { border: "#6d3fd9" },
    },
  };
}

// convierte una arista del servidor en una de vis
function toVisEdge(e: GraphEdge, index: number): Edge {
  const desdeCentro = e.source === CENTRAL_ID;
  return {
    id: index,
    from: e.source,
    to: e.destiny,
    width: 6,
    color: {
      color: desdeCentro ? "#6d3fd9" : "#cfc9e6",
      highlight: "#6d3fd9"
    },
  };
}

const OPTIONS: Options = {
  physics: false,
  interaction: { hover: true, tooltipDelay: 150, zoomView: true, dragView: true },
  nodes: {
    font: { size: 12, color: "#1d1b2b" },
    shapeProperties: { useBorderWithImage: true },
  },
  edges: { width: 1, smooth: false },
};

function Graph({ nodes, edges, onSelectMovie, hoveredMovieId }: GraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const networkRef = useRef<Network | null>(null);
  const visNodesRef = useRef<DataSet<Node> | null>(null);
  const visEdgesRef = useRef<DataSet<Edge> | null>(null);
  const onSelectMovieRef = useRef(onSelectMovie);

  useEffect(() => {
    onSelectMovieRef.current = onSelectMovie;
  }, [onSelectMovie]);

  // Identifica el nodo seleccionado y sus conexiones.
  const highlighted = useMemo(() => {
    if (hoveredMovieId === null || hoveredMovieId === undefined) {
      return null;
    }

    const movieNode = nodes.find(
      (n) => n.id_obra === hoveredMovieId
    );

    if (!movieNode) return null;

    const connectedEdges = edges.filter(
      (e) =>
        e.source === movieNode.id_nodo ||
        e.destiny === movieNode.id_nodo
    );

    const connectedNodeIds = new Set<number>([
      movieNode.id_nodo,
    ]);

    connectedEdges.forEach((e) => {
      connectedNodeIds.add(e.source);
      connectedNodeIds.add(e.destiny);
    });

    return {
      nodeId: movieNode.id_nodo,
      nodeIds: connectedNodeIds,
      edgeIds: new Set(
        connectedEdges.map((e) => edges.indexOf(e))
      ),
    };
  }, [nodes, edges, hoveredMovieId]);

  // Crea la red.
  useEffect(() => {
    if (!containerRef.current) return;

    const visNodes = new DataSet<Node>(
      nodes.map(toVisNode)
    );

    const visEdges = new DataSet<Edge>(
      edges.map(toVisEdge)
    );

    visNodesRef.current = visNodes;
    visEdgesRef.current = visEdges;

    const network = new Network(
      containerRef.current,
      {
        nodes: visNodes,
        edges: visEdges,
      },
      OPTIONS
    );

    networkRef.current = network;

    network.once("afterDrawing", () => {
      network.fit({ animation: false });
    });

    network.on("click", (params) => {
      if (params.nodes.length === 0) return;

      const clicked = nodes.find(
        (n) => n.id_nodo === params.nodes[0]
      );

      if (
        !clicked ||
        clicked.id_nodo === CENTRAL_ID ||
        clicked.id_obra === null
      ) return;

      onSelectMovieRef.current?.(clicked.id_obra);
    });

    network.on("hoverNode", (params) => {
      if (params.node !== CENTRAL_ID && containerRef.current) {
        containerRef.current.style.cursor = "pointer";
      }
    });

    network.on("blurNode", () => {
      if (containerRef.current) {
        containerRef.current.style.cursor = "default";
      }
    });

    return () => {
      network.destroy();
      networkRef.current = null;
      visNodesRef.current = null;
      visEdgesRef.current = null;
    };
  }, [nodes, edges]);

  // Actualiza estilos y centra la cámara al hacer hover.
  useEffect(() => {
    const network = networkRef.current;
    const visNodes = visNodesRef.current;
    const visEdges = visEdgesRef.current;

    if (!network || !visNodes || !visEdges) return;

    // Restaurar aspecto original.
    if (!highlighted) {
      network.unselectAll();

      visNodes.update(
        nodes.map((n) => ({
          ...toVisNode(n),
          opacity: 1,
        }))
      );

      visEdges.update(
        edges.map((e, index) => ({
          ...toVisEdge(e, index),
          color: {
            color: e.source === CENTRAL_ID ? "#6d3fd9" : "#cfc9e6",
            opacity: 1,
          },
        }))
      );

      network.fit({
        animation: {
          duration: 400,
          easingFunction: "easeInOutQuad",
        },
      });

      return;
    }

    // Resaltar la película y sus conexiones.
    visNodes.update(
      nodes.map((n) => {
        const isConnected = highlighted.nodeIds.has(n.id_nodo);
        const isTarget = n.id_nodo === highlighted.nodeId;

        return {
          ...toVisNode(n),
          opacity: isConnected ? 1 : 0.12,
          borderWidth: isTarget ? 5 : isConnected ? 3 : 1,
        };
      })
    );

    visEdges.update(
      edges.map((e, index) => {
        const isConnected = highlighted.edgeIds.has(index);

        return {
          ...toVisEdge(e, index),
          color: {
            color: isConnected ? "#6d3fd9" : "#cfc9e6",
            opacity: isConnected ? 1 : 0.08,
          },
          width: isConnected ? 6 : 1,
        };
      })
    );

    // Centrar sin acumular aumentos de zoom.
    network.focus(highlighted.nodeId, {
      scale: 0.7,
      animation: {
        duration: 400,
        easingFunction: "easeInOutQuad",
      },
    });
  }, [highlighted, nodes, edges]);

  return <div ref={containerRef} className="graph-vis" />;
}

export default Graph;
