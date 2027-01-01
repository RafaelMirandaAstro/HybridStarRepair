# HybridStarRepair 0.12 · HSR12 experimental

HSR12 combina dos imágenes sin estrellas para tratar zonas donde la extracción ha dejado una textura demasiado uniforme. La reparación es una estimación. Conviene compararla con las entradas antes de usarla.

## Descargar el script

1. Abre [HybridStarRepair_12_DobleEvaluacion.js](./HybridStarRepair_12_DobleEvaluacion.js).
2. Pulsa **Download raw file** (flecha hacia abajo sobre el código). Guarda el archivo con extensión `.js`.
3. Esta versión se ejecuta manualmente. El paquete 0.3 de la página principal corresponde a una versión anterior.

El script experimental se distribuye sin firma digital. Revisa el código antes de ejecutarlo y mantén las preferencias de seguridad de PixInsight.

## Preparar las imágenes en PixInsight

Abre tres imágenes lineales como vistas principales. Deben estar alineadas, a la misma escala, con las mismas dimensiones (mínimo 49 × 49 píxeles), todas RGB o todas monocromas y sin canal alfa. Usa estos identificadores exactos en PixInsight, respetando las mayúsculas.

| Identificador | Imagen |
| --- | --- |
| `Original` | Imagen con estrellas de la que partieron ambas extracciones |
| `SX` | Resultado sin estrellas de StarXTerminator |
| `MLSE` | Resultado sin estrellas de MLStarExtraction |

Usa las imágenes anteriores al estirado. Las versiones estiradas con MSAS sirven para la comparación visual posterior.

## Ejecutar y comprobar

1. En PixInsight, abre **Script → Execute Script File** y selecciona el archivo descargado.
2. Si la consola indica «Faltan vistas», revisa los identificadores de las ventanas principales. Si un identificador ya está en uso, comprueba qué imagen lo tiene antes de cambiarlo.
3. Revisa las tres ventanas nuevas.

| Salida | Qué comprobar |
| --- | --- |
| `HSR12_Prueba` | Compara el resultado con SX en la misma zona y con el mismo estirado de pantalla. Busca discontinuidades, halos y cambios de color. |
| `HSR12_Mascara` | El blanco indica las zonas de intervención y los grises muestran la transición. |
| `HSR12_Diagnostico` | Visualiza sin STF. El blanco marca propuestas del criterio base y el cian las incorporadas por doble evaluación. La consola explica los descartes. |

Conserva las entradas. Las salidas no copian los metadatos ni la solución astrométrica.

Autoría de Rafael Miranda. Idea original y fundamento metodológico de Ignacio Rodríguez Fernández (Nacho). Desarrollo asistido por IA.
