import assert from "node:assert/strict";
import http from "node:http";
import { describe, it } from "node:test";
import { detectLocalEmbedding, pickOllamaEmbeddingModel } from "../src/engine/embedding-detect.js";

async function startTagsServer(models: unknown[]): Promise<{ endpoint: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/api/tags") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ models }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("failed to resolve test server address");
  }
  return {
    endpoint: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function reserveClosedPort(): Promise<number> {
  const server = http.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("failed to allocate a probe port");
  }
  const port = address.port;
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  return port;
}

describe("v7.1 P0: local Ollama embedding detection", () => {
  it("picks embedding models with deterministic priority", () => {
    assert.equal(
      pickOllamaEmbeddingModel(["mxbai-embed-large:latest", "nomic-embed-text:v1.5", "nomic-embed-text:latest"]),
      "nomic-embed-text:latest",
    );
    assert.equal(
      pickOllamaEmbeddingModel(["mxbai-embed-large:latest", "nomic-embed-text:v1.5"]),
      "nomic-embed-text:v1.5",
    );
    assert.equal(
      pickOllamaEmbeddingModel(["llama3.2:latest", "mxbai-embed-large:latest"]),
      "mxbai-embed-large:latest",
    );
    assert.equal(pickOllamaEmbeddingModel(["llama3.2:latest", "qwen2.5:7b"]), undefined);
    assert.equal(pickOllamaEmbeddingModel([]), undefined);
  });

  it("detects a local Ollama embedding model from GET /api/tags", async () => {
    const srv = await startTagsServer([{ name: "llama3.2:latest" }, { name: "nomic-embed-text:latest" }]);
    try {
      const res = await detectLocalEmbedding({ endpoint: srv.endpoint });
      assert.equal(res.available, true);
      assert.equal(res.provider, "ollama");
      assert.equal(res.endpoint, srv.endpoint);
      assert.equal(res.model, "nomic-embed-text:latest");
      assert.ok(res.reason.includes("nomic-embed-text"));
    } finally {
      await srv.close();
    }
  });

  it("returns unavailable without throwing when no embedding model is reported", async () => {
    const srv = await startTagsServer([]);
    try {
      const res = await detectLocalEmbedding({ endpoint: `${srv.endpoint}/` });
      assert.equal(res.available, false);
      assert.equal(res.provider, "none");
      assert.equal(res.model, undefined);
      assert.equal(res.endpoint, srv.endpoint);
    } finally {
      await srv.close();
    }
  });

  it("returns unavailable without throwing when the endpoint refuses connections", async () => {
    const port = await reserveClosedPort();
    const res = await detectLocalEmbedding({ endpoint: `http://127.0.0.1:${port}`, timeoutMs: 800 });
    assert.equal(res.available, false);
    assert.equal(res.provider, "none");
    assert.equal(res.model, undefined);
    assert.ok(res.reason.length > 0);
  });
});
