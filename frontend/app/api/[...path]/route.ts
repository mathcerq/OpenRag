import { NextRequest, NextResponse } from "next/server";

const BACKEND_HOST = process.env.OPENRAG_BACKEND_HOST || "localhost";
const BACKEND_URL = `http://${BACKEND_HOST}:8000`;

async function proxyRequest(
  request: NextRequest,
  params: { path: string[] }
): Promise<Response | NextResponse> {
  const path = params.path.join("/");
  const url = new URL(request.url);
  // Proxy is mounted at /api/[...path], so path does NOT include the leading "api/"
  // Backend routes are prefixed with /api/, so we must restore it.
  const backendUrl = `${BACKEND_URL}/api/${path}${url.search}`;

  // Forward headers
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    // Skip host header (will be set by fetch to backend)
    if (key.toLowerCase() !== "host") {
      headers.set(key, value);
    }
  });

  // Explicitly forward Cookie header
  const cookie = request.headers.get("cookie");
  if (cookie) {
    headers.set("cookie", cookie);
  }

  try {
    const body =
      request.method !== "GET" && request.method !== "HEAD"
        ? await request.arrayBuffer()
        : undefined;

    const backendResponse = await fetch(backendUrl, {
      method: request.method,
      headers,
      body,
    });

    // Build response headers
    const responseHeaders = new Headers();
    backendResponse.headers.forEach((value, key) => {
      // Forward Set-Cookie and other important headers
      responseHeaders.set(key, value);
    });

    // SSE streaming passthrough — avoid buffering the entire response
    const contentType = backendResponse.headers.get("content-type") || "";
    if (contentType.includes("text/event-stream") && backendResponse.body) {
      return new Response(backendResponse.body, {
        status: backendResponse.status,
        headers: responseHeaders,
      });
    }

    const responseBody = await backendResponse.arrayBuffer();

    return new NextResponse(responseBody, {
      status: backendResponse.status,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Backend proxy error:", error);
    return NextResponse.json(
      {
        error: "Backend unavailable",
        detail: "Could not connect to the backend service",
      },
      { status: 502 }
    );
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(request, await params);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(request, await params);
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(request, await params);
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(request, await params);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return proxyRequest(request, await params);
}
