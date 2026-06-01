import axios, { AxiosInstance, AxiosError } from "axios";
import { DEFAULT_TIMEOUT_MS } from "./constants.js";

let client: AxiosInstance | null = null;

export function getClient(): AxiosInstance {
  if (!client) {
    const baseURL = process.env.NIFI_URL ?? "http://localhost:8080/nifi-api";
    const token = process.env.NIFI_TOKEN;
    const username = process.env.NIFI_USERNAME;
    const password = process.env.NIFI_PASSWORD;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Accept": "application/json",
    };

    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    } else if (username && password) {
      headers["Authorization"] = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
    }

    client = axios.create({
      baseURL,
      timeout: DEFAULT_TIMEOUT_MS,
      headers,
    });
  }
  return client;
}

export function resetClient(): void {
  client = null;
}

export function setAuthToken(token: string): void {
  client = null;
  process.env.NIFI_TOKEN = token;
}

export function handleApiError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response) {
      const status = error.response.status;
      const data = error.response.data as { message?: string } | string;
      const message = typeof data === "object" && data?.message ? data.message : String(data ?? "");
      switch (status) {
        case 400:
          return `Error 400 Bad Request: ${message || "Invalid request parameters."}`;
        case 401:
          return "Error 401 Unauthorized: Authentication required. Set NIFI_TOKEN, or NIFI_USERNAME + NIFI_PASSWORD environment variables, or use nifi_create_access_token.";
        case 403:
          return "Error 403 Forbidden: You do not have permission to perform this action.";
        case 404:
          return `Error 404 Not Found: The requested resource does not exist. Check the ID is correct.`;
        case 409:
          return `Error 409 Conflict: ${message || "The resource is in an incompatible state for this operation (e.g., trying to delete a running processor)."}`;
        case 429:
          return "Error 429 Too Many Requests: Rate limit exceeded. Please wait before retrying.";
        case 503:
          return "Error 503 Service Unavailable: NiFi is not ready or clustered node is disconnected.";
        default:
          return `Error ${status}: ${message || error.message}`;
      }
    } else if (error.code === "ECONNABORTED") {
      return `Error: Request timed out after ${DEFAULT_TIMEOUT_MS}ms. NiFi may be busy or unreachable.`;
    } else if (error.code === "ECONNREFUSED") {
      return `Error: Connection refused. Is NiFi running at ${process.env.NIFI_URL ?? "http://localhost:8080/nifi-api"}?`;
    } else if (error.code === "ENOTFOUND") {
      return `Error: Host not found. Check the NIFI_URL environment variable.`;
    }
  }
  return `Error: ${error instanceof Error ? error.message : String(error)}`;
}

export async function nifiGet<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  const response = await getClient().get<T>(path, { params });
  return response.data;
}

export async function nifiPost<T>(path: string, body?: unknown): Promise<T> {
  const response = await getClient().post<T>(path, body);
  return response.data;
}

export async function nifiPut<T>(path: string, body: unknown): Promise<T> {
  const response = await getClient().put<T>(path, body);
  return response.data;
}

export async function nifiDelete<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  const response = await getClient().delete<T>(path, { params });
  return response.data;
}
