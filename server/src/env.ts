/** Powiązania Workera skonfigurowane w wrangler.jsonc. */
export interface Env {
  DB: D1Database;
  /** Limit zakładania kont na adres IP (Cloudflare Rate Limiting). */
  RL_NEW_PLAYER?: RateLimit;
  /** Limit prób dołączenia do pokoju z jednego adresu IP (klucz: adres i pokój). */
  RL_ROOM_JOIN?: RateLimit;
  /** Pokoje znajomych na żywo: jeden Durable Object (RoomHub) na pokój. Brak w testach API. */
  ROOMS?: DurableObjectNamespace;
  /** Lista stron (origin) oddzielonych przecinkami, z których przeglądarka może wołać API. */
  ALLOWED_ORIGINS?: string;
}

export interface Player {
  id: string;
  nick: string | null;
  banned: number;
  created_at: number;
  /** Pokój znajomych, w którym jest gracz (najwyżej jeden), albo null. */
  room_id: string | null;
}
