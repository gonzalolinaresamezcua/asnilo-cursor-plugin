import { describe, expect, it, vi } from "vitest";
import { AsniloApiError, AsniloClient } from "../src/api-client.js";

describe("AsniloClient", () => {
  it("envía autenticación Bearer y usa la ruta esperada", async () => {
    const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.example/v1/storage");
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer asn_test",
      );
      return Response.json({
        contractedGb: 5,
        usedGb: 1,
        availableGb: 4,
      });
    }) as unknown as typeof fetch;
    const client = new AsniloClient("https://api.example/", "asn_test", fetcher);

    await expect(client.storage()).resolves.toEqual({
      contractedGb: 5,
      usedGb: 1,
      availableGb: 4,
    });
  });

  it("convierte errores HTTP en AsniloApiError", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ error: "Clave no válida" }, { status: 401 }),
    ) as unknown as typeof fetch;
    const client = new AsniloClient("https://api.example", "bad", fetcher);

    await expect(client.account()).rejects.toMatchObject({
      message: "Clave no válida",
      status: 401,
    } satisfies Partial<AsniloApiError>);
  });
});
