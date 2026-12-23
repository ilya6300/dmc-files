import axios, { InternalAxiosRequestConfig } from "axios";
import config from "../config.json";
// import { restoreSessionToken } from "../stores/appState";

export const req = axios.create({
  baseURL: config.API_BASE_URL,
});

export const publicReq = axios.create({
  baseURL: config.API_BASE_URL,
});

let getAccessToken: () => string | null = () => null;

export function setAccessTokenProvider(provider: () => string | null): void {
  getAccessToken = provider;
}

req.interceptors.request.use((requestConfig) => {
  const token = getAccessToken();

  if (token) {
    requestConfig.headers.set("Authorization", `Bearer ${token}`);
  }

  return requestConfig;
});

export const subReq = axios.create({
  baseURL: config.SUB_API_BASE_URL,
});


subReq.interceptors.request.use(
  async (requestConfig: InternalAxiosRequestConfig) => {
    const token = getAccessToken();

    if (token) {
      requestConfig.headers.set("Authorization", `Bearer ${token}`);
    }

    return requestConfig;
  },
);

export const apiB24 = axios.create({
  baseURL: config.BITRIX_API,
});

apiB24.interceptors.request.use(
  async (requestConfig: InternalAxiosRequestConfig) => {
    // const token = getAccessToken();

    // if (token) {
    //   requestConfig.headers.set("Authorization", `Bearer ${token}`);
    // }

    return requestConfig;
  },
);
