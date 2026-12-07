import axios, { InternalAxiosRequestConfig } from "axios";
import config from "../config.json";
// import { restoreSessionToken } from "../stores/appState";

export const req = axios.create({
  baseURL: config.API_BASE_URL,
  timeout: 600000,
});

/** Путь относительно хоста для эндпоинтов API v3 (baseURL клиента — v1). */

req.interceptors.request.use((requestConfig: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem("at");
  const key = localStorage.getItem("k");

  if (!token || !key) {
    return requestConfig;
  }

  // try {
  //   const restoredToken = restoreSessionToken(token, key);
  //   requestConfig.headers.set("Authorization", `Bearer ${restoredToken}`);
  // } catch {
  //   localStorage.removeItem("at");
  //   localStorage.removeItem("k");
  // }

  return requestConfig;
});
