import { describe, expect, it } from "vitest";
import AuthService from "./AuthService";

describe("GitHub OAuth entry URLs", () => {
    it("builds the login URL with an encoded site-relative redirect", () => {
        expect(AuthService.githubLoginUrl("/rd/requirements/4?tab=comments")).toBe(
            "/api/v1/auth/oauth/github?redirect=%2Frd%2Frequirements%2F4%3Ftab%3Dcomments",
        );
    });

    it("builds the binding URL for the account security page", () => {
        expect(AuthService.githubBindUrl("/personal?tab=security")).toBe(
            "/api/v1/auth/oauth/github/bind?redirect=%2Fpersonal%3Ftab%3Dsecurity",
        );
    });

    it("does not forward protocol-relative redirect targets", () => {
        expect(AuthService.githubLoginUrl("//evil.example")).toBe("/api/v1/auth/oauth/github");
        expect(AuthService.githubBindUrl("//evil.example")).toBe("/api/v1/auth/oauth/github/bind");
        expect(AuthService.githubBindUrl("https://evil.example")).toBe("/api/v1/auth/oauth/github/bind");
    });
});
