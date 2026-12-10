import { Hono } from "hono";
import { swaggerUI } from "@hono/swagger-ui";

export const docs = new Hono();

docs.get("/openapi.yaml", async (c) => {
    const spec = await Bun.file(
        new URL("./openapi.yaml", import.meta.url)
    ).text();

    return c.body(spec, 200, {
        "Content-Type": "application/yaml; charset=utf-8"
    });
});

docs.get("/docs", swaggerUI({
    url: "/openapi.yaml"
}));