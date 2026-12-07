"""Genera los catálogos JSON que consume la PWA a partir de las fuentes oficiales.

Uso:
    python scripts/generar_catalogos.py

Fuentes (se pueden sobreescribir con variables de entorno):
    CLUES_PARQUET  Ruta del parquet operativo (clues_en_operacion.parquet).
    CLUES_EXCEL    Ruta del Excel oficial de establecimientos de salud.

Salidas (en src/data):
    unidades_catalogo.json  Datos generales por CLUES.
    coordenadas_clues.json  latitud/longitud por CLUES.
    direcciones_clues.json  Domicilio por CLUES.

Este script puede ejecutarse desde una celda del notebook con:
    %run scripts/generar_catalogos.py
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
DATOS = RAIZ / "src" / "data"

PARQUET = Path(
    os.environ.get(
        "CLUES_PARQUET",
        Path.home() / "Downloads" / "clues_en_operacion.parquet",
    )
)
EXCEL = Path(
    os.environ.get(
        "CLUES_EXCEL",
        Path.home() / "Downloads" / "ESTABLECIMIENTO_SALUD_202610.xlsx",
    )
)

COLUMNAS_DIRECCION = {
    "CLUES": "clues",
    "NUMERO EXTERIOR": "numeroExterior",
    "TIPO DE VIALIDAD": "tipoVialidad",
    "VIALIDAD": "vialidad",
    "TIPO DE ASENTAMIENTO": "tipoAsentamiento",
    "ASENTAMIENTO": "asentamiento",
    "CODIGO POSTAL": "codigoPostal",
}


def escribir_json(ruta: Path, datos: dict) -> None:
    with ruta.open("w", encoding="utf-8") as archivo:
        json.dump(
            datos,
            archivo,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=True,
        )
    print(f"{ruta.name}: {len(datos)} registros ({ruta.stat().st_size:,} bytes)")


def limpiar_texto(valor: object) -> str:
    if valor is None or (isinstance(valor, float) and pd.isna(valor)):
        return ""
    texto = str(valor).strip()
    return "" if texto.lower() in {"nan", "none"} else texto


def generar_desde_parquet() -> dict:
    columnas = [
        "clues_imb",
        "nombre_de_la_unidad",
        "nombre_de_tipologia",
        "clave_de_la_entidad",
        "entidad",
        "clave_del_municipio",
        "municipio",
        "estatus_de_operacion",
        "nivel_atencion",
        "latitud",
        "longitud",
    ]
    df = pd.read_parquet(PARQUET, columns=columnas)
    df["clues_imb"] = df["clues_imb"].astype(str).str.strip().str.upper()
    df = df.drop_duplicates(subset=["clues_imb"], keep="last")

    catalogo = {}
    for fila in df.itertuples(index=False):
        catalogo[fila.clues_imb] = [
            limpiar_texto(fila.nombre_de_la_unidad),
            limpiar_texto(fila.nombre_de_tipologia),
            str(fila.clave_de_la_entidad).zfill(2),
            limpiar_texto(fila.entidad),
            str(fila.clave_del_municipio).zfill(3),
            limpiar_texto(fila.municipio),
            limpiar_texto(fila.estatus_de_operacion),
            limpiar_texto(fila.nivel_atencion),
        ]

    escribir_json(DATOS / "unidades_catalogo.json", catalogo)

    coordenadas = {}
    for fila in df.itertuples(index=False):
        if pd.isna(fila.latitud) or pd.isna(fila.longitud):
            continue
        latitud = float(fila.latitud)
        longitud = float(fila.longitud)
        if not (-90 <= latitud <= 90 and -180 <= longitud <= 180):
            continue
        coordenadas[fila.clues_imb] = [round(latitud, 6), round(longitud, 6)]

    escribir_json(DATOS / "coordenadas_clues.json", coordenadas)
    return catalogo


def generar_direcciones(catalogo: dict) -> None:
    df = pd.read_excel(
        EXCEL,
        sheet_name="CLUES_202610",
        usecols=list(COLUMNAS_DIRECCION.keys()),
        dtype=str,
    )
    df = df.rename(columns=COLUMNAS_DIRECCION)
    df["clues"] = df["clues"].astype(str).str.strip().str.upper()
    df = df[df["clues"].isin(catalogo)]
    df = df.drop_duplicates(subset=["clues"], keep="first")

    for columna in COLUMNAS_DIRECCION.values():
        df[columna] = df[columna].map(limpiar_texto)

    direcciones = df.set_index("clues").to_dict(orient="index")
    escribir_json(DATOS / "direcciones_clues.json", direcciones)


def main() -> None:
    if not PARQUET.exists():
        raise SystemExit(f"No se encontró el parquet: {PARQUET}")
    if not EXCEL.exists():
        raise SystemExit(f"No se encontró el Excel: {EXCEL}")

    catalogo = generar_desde_parquet()
    generar_direcciones(catalogo)


if __name__ == "__main__":
    main()
