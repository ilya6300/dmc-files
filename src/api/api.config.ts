import axios, { InternalAxiosRequestConfig } from "axios";
import config from "../config.json";
// import { restoreSessionToken } from "../stores/appState";

export const req = axios.create({
  baseURL: config.API_BASE_URL,
});
req.interceptors.request.use((requestConfig: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem("at");
  const key = localStorage.getItem("k");

  if (!token || !key) {
    return requestConfig;
  }
  return requestConfig;
});

export const subReq = axios.create({
  baseURL: config.SUB_API_BASE_URL,
});
subReq.interceptors.request.use((requestConfig: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem("at");
  const key = localStorage.getItem("k");

  if (!token || !key) {
    return requestConfig;
  }
  return requestConfig;
});

export const apiB24 = axios.create({
  baseURL: config.BITRIX_API,
});
subReq.interceptors.request.use((requestConfig: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem("at");
  const key = localStorage.getItem("k");

  if (!token || !key) {
    return requestConfig;
  }
  return requestConfig;
});
