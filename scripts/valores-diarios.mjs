/**
 * Valor de cada jugador cada día, en miles de euros con tres decimales: `valores[id][n]`
 * es el del día `desde` + n. Lo lee el Worker para saber con qué cláusula empezó cada
 * fichaje, y para eso hace falta el euro exacto.
 */
const DIA_MS = 86_400_000;

export function valoresDiarios(historicos) {
  const desde = historicos.map((h) => h.valores[0].fecha).sort()[0];
  const indice = (fecha) => Math.round((Date.parse(fecha) - Date.parse(desde)) / DIA_MS);
  return {
    desde,
    exacto: true,
    valores: Object.fromEntries(
      historicos.map(({ id, valores }) => {
        const fila = Array(indice(valores.at(-1).fecha) + 1).fill(null);
        for (const v of valores) fila[indice(v.fecha)] = v.valor / 1000;
        return [id, fila];
      })
    ),
  };
}
