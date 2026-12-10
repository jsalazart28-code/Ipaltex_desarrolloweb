
import mysql from "mysql2/promise";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": process.env.CORS_ORIGIN || "*",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS"
};

const response = (statusCode, data) => ({
  statusCode,
  headers,
  body: JSON.stringify(data)
});

export const handler = async (event) => {
  if (event.requestContext?.http?.method === "OPTIONS" ||
      event.httpMethod === "OPTIONS") {
    return response(200, { message: "OK" });
  }

  let connection;

  try {
    const method = event.requestContext?.http?.method ||
      event.httpMethod || "GET";

    const path = (event.rawPath || event.path || "/")
      .replace(/\/+$/, "") || "/";

    const segments = path.split("/").filter(Boolean);
    const resource = segments[0]?.toLowerCase();
    const id = segments[1] ? Number(segments[1]) : null;

    const body = typeof event.body === "string"
      ? JSON.parse(event.isBase64Encoded
          ? Buffer.from(event.body, "base64").toString()
          : event.body)
      : (event.body || {});

    const params = event.queryStringParameters || {};

    connection = await mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      port: Number(process.env.DB_PORT || 3306),
      connectTimeout: 10000
    });

    // ==========================================
    // PRODUCTOS
    // ==========================================

    if (["producto", "productos"].includes(resource)) {

      // GET: LISTAR PRODUCTOS
      if (method === "GET" && !id) {
        const [rows] = await connection.execute(`
          SELECT
            p.*,
            c.nombre AS categoria,
            p.codigo AS code,
            p.nombre AS name
          FROM productos p
          INNER JOIN categorias c
            ON p.id_categoria = c.id_categoria
          WHERE p.activo = 1
          ORDER BY p.id_producto DESC
        `);

        return response(200, rows);
      }

      // GET: DETALLE DE PRODUCTO
      if (method === "GET" && id) {
        const [rows] = await connection.execute(`
          SELECT
            p.*,
            c.nombre AS categoria,
            p.codigo AS code,
            p.nombre AS name
          FROM productos p
          INNER JOIN categorias c
            ON p.id_categoria = c.id_categoria
          WHERE p.id_producto = ?
            AND p.activo = 1
        `, [id]);

        if (!rows.length) {
          return response(404, {
            message: "Producto no encontrado"
          });
        }

        const [variantes] = await connection.execute(`
          SELECT
            v.id_variante,
            v.id_producto,
            v.codigo_variante,
            v.id_color,
            co.nombre AS color,
            co.codigo_hex,
            COALESCE(SUM(i.stock_metros), 0) AS stock_metros
          FROM variantes_producto v
          INNER JOIN colores co
            ON v.id_color = co.id_color
          LEFT JOIN inventario i
            ON v.id_variante = i.id_variante
          WHERE v.id_producto = ?
            AND v.activo = 1
          GROUP BY
            v.id_variante,
            v.id_producto,
            v.codigo_variante,
            v.id_color,
            co.nombre,
            co.codigo_hex
        `, [id]);

        return response(200, {
          ...rows[0],
          variantes,
          colors: variantes
        });
      }

      // POST: CREAR PRODUCTO
      if (method === "POST") {
        const codigo = body.codigo || body.code;
        const nombre = body.nombre || body.name;

        if (!codigo || !nombre ||
            !body.id_categoria ||
            body.precio_por_metro === undefined) {
          return response(400, {
            message: "Faltan campos obligatorios: codigo, nombre, id_categoria y precio_por_metro"
          });
        }

        const [result] = await connection.execute(`
          INSERT INTO productos (
            codigo,
            nombre,
            descripcion,
            id_categoria,
            composicion,
            ancho_cm,
            gramaje_gsm,
            precio_por_metro,
            imagen_url,
            activo
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `, [
          codigo,
          nombre,
          body.descripcion || null,
          body.id_categoria,
          body.composicion || null,
          body.ancho_cm ?? null,
          body.gramaje_gsm ?? null,
          body.precio_por_metro,
          body.imagen_url || null
        ]);

        return response(201, {
          message: "Producto creado correctamente",
          id_producto: result.insertId
        });
      }

      // PUT: ACTUALIZAR PRODUCTO
      if (method === "PUT" && id) {
        const fields = {
          codigo: body.codigo ?? body.code,
          nombre: body.nombre ?? body.name,
          descripcion: body.descripcion,
          id_categoria: body.id_categoria,
          composicion: body.composicion,
          ancho_cm: body.ancho_cm,
          gramaje_gsm: body.gramaje_gsm,
          precio_por_metro: body.precio_por_metro,
          imagen_url: body.imagen_url,
          activo: body.activo
        };

        const updates = Object.entries(fields)
          .filter(([, value]) => value !== undefined);

        if (!updates.length) {
          return response(400, {
            message: "No hay campos para actualizar"
          });
        }

        const columns = updates.map(([key]) => `\`${key}\` = ?`);
        const values = updates.map(([, value]) => value);

        const [result] = await connection.execute(
          `UPDATE productos SET ${columns.join(", ")}
           WHERE id_producto = ?`,
          [...values, id]
        );

        return response(200, {
          message: "Producto actualizado correctamente",
          affectedRows: result.affectedRows
        });
      }

      // DELETE: ELIMINAR PRODUCTO LÓGICAMENTE
      if (method === "DELETE" && id) {
        const [result] = await connection.execute(`
          UPDATE productos
          SET activo = 0
          WHERE id_producto = ?
        `, [id]);

        return response(200, {
          message: "Producto desactivado correctamente",
          affectedRows: result.affectedRows
        });
      }
    }

    // ==========================================
    // CATEGORÍAS
    // ==========================================

    if (resource === "categorias" && method === "GET") {
      const [rows] = await connection.execute(`
        SELECT * FROM categorias ORDER BY nombre
      `);
      return response(200, rows);
    }

    // ==========================================
    // COLORES
    // ==========================================

    if (resource === "colores" && method === "GET") {
      const [rows] = await connection.execute(`
        SELECT * FROM colores ORDER BY nombre
      `);
      return response(200, rows);
    }

    // ==========================================
    // VARIANTES
    // ==========================================

    if (resource === "variantes" && method === "GET") {
      const [rows] = await connection.execute(`
        SELECT
          v.*,
          p.codigo AS codigo_producto,
          p.nombre AS producto,
          c.nombre AS color,
          c.codigo_hex
        FROM variantes_producto v
        INNER JOIN productos p
          ON v.id_producto = p.id_producto
        INNER JOIN colores c
          ON v.id_color = c.id_color
        WHERE v.activo = 1
        ORDER BY v.id_variante
      `);
      return response(200, rows);
    }

    // ==========================================
    // UBICACIONES
    // ==========================================

    if (resource === "ubicaciones" && method === "GET") {
      const [rows] = await connection.execute(`
        SELECT * FROM ubicaciones
        WHERE activo = 1
        ORDER BY nombre
      `);
      return response(200, rows);
    }

    // ==========================================
    // INVENTARIO
    // ==========================================

    if (resource === "inventario" && method === "GET") {
      const [rows] = await connection.execute(`
        SELECT
          i.id_inventario,
          i.id_variante,
          i.id_ubicacion,
          i.stock_metros,
          i.stock_minimo_metros,
          i.actualizado_en,
          v.codigo_variante,
          p.codigo AS codigo_producto,
          p.nombre AS producto,
          c.nombre AS color,
          u.nombre AS ubicacion,
          u.tipo AS tipo_ubicacion
        FROM inventario i
        INNER JOIN variantes_producto v
          ON i.id_variante = v.id_variante
        INNER JOIN productos p
          ON v.id_producto = p.id_producto
        INNER JOIN colores c
          ON v.id_color = c.id_color
        INNER JOIN ubicaciones u
          ON i.id_ubicacion = u.id_ubicacion
        ORDER BY p.nombre, u.nombre
      `);

      return response(200, rows);
    }

    return response(404, {
      message: "Ruta o método no encontrado",
      path,
      method
    });

  } catch (error) {
    console.error("Error en funProductos:", error);

    return response(500, {
      message: "Error interno al procesar la solicitud",
      error: error.message
    });

  } finally {
    if (connection) {
      await connection.end().catch(console.error);
    }
  }
};
