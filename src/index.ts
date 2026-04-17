import clientHtml from "./templates/client.html";
import { DrawingRoom } from "./drawing-room";

export { DrawingRoom };

interface Env {
  DRAWING_ROOM: DurableObjectNamespace;
}

function htmlResponse(body: string): Response {
  return new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      const roomId = url.searchParams.get("room") ?? "default";
      const stub = env.DRAWING_ROOM.get(env.DRAWING_ROOM.idFromName(roomId));
      return stub.fetch(request);
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return htmlResponse(clientHtml);
    }

    return new Response("Not Found", { status: 404 });
  },
};
