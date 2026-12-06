import { createContext, useContext, useState, useEffect } from "react";
import { apiFetch } from "./api";

const AuthContext = createContext();

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const storedToken = localStorage.getItem("token");
        if (!storedToken) {
            setLoading(false);
            return;
        }

        let cancelled = false;

        apiFetch("/auth/me")
            .then((data) => {
                if (cancelled) return;
                setUser(data.user);
                localStorage.setItem("user", JSON.stringify(data.user));
            })
            .catch(() => {
                if (cancelled) return;
                setUser(null);
                localStorage.removeItem("user");
                localStorage.removeItem("token");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, []);

    const login = (userData, token) => {
        setUser(userData);
        localStorage.setItem("user", JSON.stringify(userData));
        localStorage.setItem("token", token);
    };

    const logout = () => {
        setUser(null);
        localStorage.removeItem("user");
        localStorage.removeItem("token");
    };

    return (
        <AuthContext.Provider value={{ user, login, logout, loading }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    return useContext(AuthContext);
}
