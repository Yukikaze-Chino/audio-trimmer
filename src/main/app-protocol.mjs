import path from "node:path";
import { pathToFileURL } from "node:url";

const APP_SCHEME = "app";
const APP_HOST = "bundle";

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

function resolveRendererFile(rendererRoot, pathname) {
  const decodedPath = decodeURIComponent(pathname);
  const relativeRequest = decodedPath.replace(/^\/+/, "");
  const target = path.resolve(rendererRoot, relativeRequest || "index.html");
  const relative = path.relative(rendererRoot, target);
  if (
    relative.startsWith("..") ||
    path.isAbsolute(relative) ||
    relative === ""
  ) {
    return relative === "" ? path.join(rendererRoot, "index.html") : null;
  }
  return target;
}

export function registerAppScheme(protocol) {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
      },
    },
  ]);
}

export function installAppProtocol({
  protocol,
  net,
  rendererRoot,
  audioService,
}) {
  const resolvedRendererRoot = path.resolve(rendererRoot);

  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== APP_HOST) return notFound();

    if (url.pathname.startsWith("/preview/")) {
      const token = decodeURIComponent(url.pathname.slice("/preview/".length));
      if (!/^[0-9a-f-]{36}$/i.test(token)) return notFound();
      const previewPath = audioService.previewPathForToken(token);
      if (!previewPath) return notFound();
      return net.fetch(pathToFileURL(previewPath).toString());
    }

    const rendererPath = resolveRendererFile(
      resolvedRendererRoot,
      url.pathname,
    );
    if (!rendererPath) return notFound();
    return net.fetch(pathToFileURL(rendererPath).toString());
  });
}
