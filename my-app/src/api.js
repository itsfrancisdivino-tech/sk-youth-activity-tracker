function resolveApiUrl() {
    const fromEnv = (process.env.REACT_APP_API_URL || "").trim().replace(/\/$/, "");
    if (fromEnv) return fromEnv;

    const host = typeof window !== "undefined" ? window.location.hostname : "localhost";
    const port = process.env.REACT_APP_API_PORT || "5000";
    return `http://${host}:${port}`;
}

export const API_URL = resolveApiUrl();

export function getAssetUrl(path) {
    if (!path) return "";
    return /^https?:\/\//i.test(path) ? path : `${API_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

const PUBLIC_ENDPOINTS = new Set(["/login", "/signup"]);

export async function apiFetch(endpoint, options = {}) {
    const token = localStorage.getItem("token");
    const skipAuth = PUBLIC_ENDPOINTS.has(endpoint);

    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {}),
    };

    if (token && !skipAuth) {
        headers["Authorization"] = `Bearer ${token}`;
    }

    let response;
    try {
        response = await fetch(`${API_URL}${endpoint}`, {
            ...options,
            headers,
        });
    } catch (err) {
        throw new Error("Cannot reach the SK API. Start the server and check REACT_APP_API_URL if you are not on the same machine.");
    }

    let data = {};
    try {
        data = await response.json();
    } catch (err) {
        if (!response.ok) {
            throw new Error("Something went wrong.");
        }
    }

    if (!response.ok) {
        if (response.status === 401 && token && !skipAuth) {
            localStorage.removeItem("token");
            localStorage.removeItem("user");
        }
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}
