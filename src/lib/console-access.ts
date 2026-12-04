/**
 * Who may open the developer console (design 2026-12-04: developers only).
 * Pure, so it is tested in CI (tests/console-part1.test.mjs); console-auth.ts
 * applies it to every /api/console call. A developer testing the site as
 * another role keeps `developer: true` and so keeps the console. Admins and
 * moderators work in /admin.
 */
export function consoleRoleFor(claims: { role?: unknown; developer?: unknown }): "developer" | null {
  return claims.developer === true || claims.role === "developer" ? "developer" : null;
}
