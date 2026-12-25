import assert from "node:assert/strict";
import { test } from "node:test";
import { claveDe, comoInvitado, leerSaldo } from "../lib/invitado.ts";
import { quienPuedePagar } from "../lib/pagadores.ts";

test("el saldo se entiende en millones o entero, y con signo", () => {
  const casos: [string, boolean, number | null][] = [
    ["12,5", false, 12_500_000], ["12.5", false, 12_500_000], ["12.500.000", false, 12_500_000], ["12.500.000 €", true, -12_500_000],
    ["84", true, -84_000_000], ["-84,2", false, -84_200_000], ["−84,2", true, -84_200_000], ["12500000", false, 12_500_000], ["0", true, 0],
    ["", false, null], ["doce", false, null], ["12,5M", false, null], ["9.999.999.999", false, null], ["1,", false, null],
  ];
  for (const [texto, negativo, bien] of casos) assert.equal(leerSaldo(texto, negativo), bien, texto);
});

test("el equipo elegido hace de propio, y si ya no está se vuelve a preguntar", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const datos = { equipos: [{ id: "T1" }, { id: "T2" }], miEquipo: null } as any;
  assert.deepEqual(comoInvitado(datos, { equipo: "T2", saldo: -5 }).miEquipo, { id: "T2", saldo: -5, disponible: -5, ofertas: null });
  assert.equal(comoInvitado(datos, { equipo: "T2" }).miEquipo?.saldo, null);
  assert.equal(comoInvitado(datos, { equipo: "T9" }).miEquipo, null);
});

test("uno mismo no cuenta entre quienes podrían pagar su cláusula", () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const saldos = { completo: true, equipos: ["T1", "T2"].map((equipoId) => ({ equipoId, min: 9e6, max: 9e6 })) } as any;
  assert.deepEqual(quienPuedePagar(saldos, 5e6, "T1"), { seguro: ["T2"], quiza: [] });
});

test("se puede pegar el enlace entero o solo la clave", () => {
  const clave = `grupo.${"a".repeat(16)}.${"b".repeat(48)}`;
  assert.equal(claveDe(` https://x.github.io/liga/cuenta#liga=${clave}\n`), clave);
  assert.equal(claveDe(clave), clave);
  assert.equal(claveDe("https://x.github.io/liga/cuenta#clave=amigo.ab.cd"), "amigo.ab.cd");
  assert.equal(claveDe(" lectura-1234 "), "lectura-1234");
});
