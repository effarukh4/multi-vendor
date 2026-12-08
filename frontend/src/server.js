// Configure in .env (see .env.example). Vite exposes only variables that start with VITE_.
export const server = import.meta.env.VITE_SERVER_URL || "http://localhost:8000/api/v2";
export const socketEndpoint = import.meta.env.VITE_SOCKET_URL || "http://localhost:4000";
