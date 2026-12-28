// Carta real del Mirador de la Eterna Primavera (Robledo, Medellín), para su "Demo para un
// cliente". No entra a la demo general: solo se ofrece al crear la demo de ese cliente.
// Los platos y lo que se prepara no llevan costo (la cocina se paga como mercado de cocina);
// lo embotellado sí, porque se compra por unidad y se cuenta.
import type { NegocioDemo, ProductoDemo } from "./catalogo";

const plato = (nombre: string, categoria: string, precio: number, rotacion: number, boton = false): ProductoDemo => ({
  nombre,
  categoria,
  costo: 0,
  precio,
  sinStock: true,
  boton,
  rotacion,
});

/** Embotellado: se compra al proveedor (costo aproximado, la mitad del precio de la carta). */
const botella = (nombre: string, categoria: string, precio: number, rotacion: number, boton = false): ProductoDemo => ({
  nombre,
  categoria,
  costo: Math.round((precio * 0.5) / 100) * 100,
  precio,
  boton,
  rotacion,
});

const E = "Entradas";
const AD = "Adiciones";
const BC = "Bebidas calientes";
const CB = "Combos y picadas";
const MP = "Menú personal";
const CO = "Cócteles";
const TR = "Tragos";
const CA = "Cervezas artesanales";
const JA = "Jarras";
const FR = "Fríos de la Eterna";
const SN = "Sube el nivel";
const TV = "Tómate la vista";

export const MIRADOR: NegocioDemo = {
  nombre: "Mirador de la Eterna Primavera",
  direccion: "Calle 63 # 98 B 72, Robledo El Porvenir, Medellín",
  tipo: "Restaurante (carta del Mirador)",
  prefijo: "MIR",
  margen: 100,
  usuario: { usuario: "demo.mirador", nombre: "Socio del Mirador" },
  ventasDia: 45,
  baseCaja: 200_000,
  nomina: 3_600_000,
  arriendo: 2_500_000,
  ivaPorDefecto: 0,
  botonesRapidos: true,
  categorias: [E, MP, CB, AD, BC, CO, TR, JA, FR, CA, TV, SN],
  mesas: {
    zonas: [
      { zona: "Piso 1", desde: 1, hasta: 24 },
      { zona: "Piso 2", desde: 25, hasta: 52 },
    ],
    propina: 10,
    destinos: { [E]: "COCINA", [MP]: "COCINA", [CB]: "COCINA", [AD]: "COCINA", [BC]: "COCINA", [CO]: "BARRA", [TR]: "BARRA", [JA]: "BARRA", [FR]: "BARRA", [SN]: "BARRA" },
    mercadoDia: [420, 700],
  },
  proveedores: [
    { nombre: "Carnes El Llano", nit: "900456123-5", contacto: "Óscar Gómez", telefono: "3105557788" },
    { nombre: "Fruver La Cosecha", nit: "901654987-2", contacto: "Marta Rúa", telefono: "3125553344" },
    { nombre: "Distribuidora de Bebidas del Valle", nit: "901987321-7", contacto: "Camilo Vélez", telefono: "3135556789" },
    { nombre: "Licores de Antioquia (distribuidor)", nit: "890980123-1", contacto: "Sandra Mejía", telefono: "3145552211" },
  ],
  productos: [
    plato("Patacones con hogao", E, 22_000, 3, true),
    plato("Patacones con queso", E, 24_000, 2),
    plato("Patacones mixtos", E, 25_000, 3, true),
    plato("Empanadas de papa (6)", E, 22_000, 2),
    plato("Empanadas con queso (6)", E, 25_000, 2),
    plato("Nachos", E, 30_000, 2, true),
    plato("Arepa de chócolo", E, 12_000, 2),

    plato("Porción de papas a la francesa", AD, 7_000, 2),
    plato("Adición de queso", AD, 8_000, 1),
    plato("Adición de tocineta", AD, 7_000, 1),
    plato("Adición de chicharrón 250 g", AD, 18_000, 1),
    plato("Adición de carne desmechada", AD, 12_000, 1),

    plato("Migao", BC, 28_000, 1),
    plato("Chocolate en leche", BC, 12_000, 2),
    plato("Chocolate negro", BC, 10_000, 1),
    plato("Aguapanela con queso", BC, 10_000, 1),
    plato("Tinto", BC, 3_000, 3, true),
    plato("Copa de vino caliente", BC, 27_000, 2),

    plato("Combo mini hamburguesitas", CB, 60_000, 1),
    plato("Mini combo Pollito Feliz", CB, 25_000, 1),
    plato("Carne al barril (2 personas)", CB, 80_000, 2, true),
    plato("Picada mediana (2 personas)", CB, 80_000, 2, true),
    plato("Picada grande (4 personas)", CB, 140_000, 1, true),

    plato("Chicharrón paisa", MP, 30_000, 3, true),
    plato("Salchipapa primaveral", MP, 29_000, 3, true),
    plato("Hamburguesa primaveral", MP, 27_000, 3, true),
    plato("Hamburguesa sencilla", MP, 23_000, 3),
    plato("Churrasco", MP, 53_000, 2, true),
    plato("Punta de anca", MP, 55_000, 2, true),
    plato("Solomo redondo", MP, 40_000, 2),
    plato("Pechuga a la plancha", MP, 38_000, 2),
    plato("Pechuga gratinada", MP, 45_000, 2),
    plato("Costilla BBQ", MP, 45_000, 2, true),
    plato("Carne al barril personal", MP, 40_000, 3, true),

    plato("Cóctel Eterna Primavera", CO, 35_000, 2, true),
    plato("Fuego en el Mirador", CO, 25_000, 2),
    plato("Mojito clásico", CO, 28_000, 2, true),
    plato("Mojito saborizado", CO, 30_000, 2),
    plato("Margarita clásica", CO, 24_000, 1),
    plato("Margarita saborizada", CO, 27_000, 1),
    plato("Sunrise Otoño", CO, 24_000, 1),
    plato("Daiquiri Invierno", CO, 24_000, 1),
    plato("Verano", CO, 33_000, 1),
    plato("Copa de sangría", CO, 25_000, 2),
    plato("Copa vino caliente (cóctel)", CO, 28_000, 1),
    plato("Margarita frozen", CO, 30_000, 1),

    plato("Trago Whisky Buchanan's Máster", TR, 29_000, 1),
    plato("Trago Tequila José Cuervo", TR, 16_000, 1),
    plato("Trago Ron Viejo de Caldas", TR, 8_000, 2),
    plato("Trago Aguardiente", TR, 7_000, 3, true),

    botella("Cerveza BBC", CA, 20_000, 1),
    botella("Madre Monte Viva la Cerveza", CA, 20_000, 1),
    botella("Madre Monte Mística", CA, 20_000, 1),
    botella("Madre Monte Sangre Negra", CA, 20_000, 0.5),
    botella("Cuates", CA, 16_000, 1),
    botella("Madre Monte Vagabundo", CA, 20_000, 0.5),
    botella("Cerveza 3 Cordilleras", CA, 12_000, 1),

    plato("Jarra sangría vino tinto", JA, 80_000, 1),
    plato("Jarra limonada de cereza", JA, 40_000, 1),
    plato("Jarra limonada natural", JA, 30_000, 2, true),
    plato("Jarra limonada de coco", JA, 40_000, 1),
    plato("Jarra jugo natural", JA, 40_000, 1),
    plato("Jarra refajo", JA, 30_000, 1),

    plato("Milo frío", FR, 15_000, 1),
    plato("Jugo en agua", FR, 10_000, 4, true),
    plato("Jugo en leche", FR, 13_000, 3, true),
    plato("Limonada natural", FR, 12_000, 3, true),
    plato("Limonada saborizada", FR, 14_000, 2),
    plato("Soda saborizada", FR, 15_000, 2),
    plato("Michelada Quatro saborizada", FR, 14_000, 1),
    plato("Michelada Sprite saborizada", FR, 15_000, 1),
    plato("Típico paisa", FR, 15_000, 1),
    plato("Cerveza nacional saborizada", FR, 15_000, 2),
    plato("Smirnoff saborizado", FR, 24_000, 1),
    plato("Corona saborizada", FR, 18_000, 1),
    plato("Club Colombia saborizada", FR, 16_000, 1),
    plato("3 Cordilleras saborizada", FR, 17_000, 0.5),
    plato("Heineken saborizada", FR, 18_000, 0.5),
    plato("Stella saborizada", FR, 18_000, 0.5),
    plato("Michelada tradicional", FR, 12_000, 2, true),

    botella("Tequila Don Julio Reposado", SN, 400_000, 0.1),
    botella("Buchanan's Master", SN, 350_000, 0.2),
    botella("Buchanan's Deluxe", SN, 330_000, 0.2),
    botella("Old Parr", SN, 320_000, 0.1),
    botella("Aguardiente Manzanares litro", SN, 150_000, 0.3),
    botella("Aguardiente Manzanares botella", SN, 110_000, 0.3),
    botella("Aguardiente Manzanares media", SN, 65_000, 0.4),
    botella("Vino Gato Negro", SN, 130_000, 0.2),
    botella("Red Label", SN, 190_000, 0.2),
    botella("Ron Viejo de Caldas 8 años botella", SN, 200_000, 0.1),
    botella("Tequila José Cuervo botella", SN, 200_000, 0.1),
    botella("Ron Viejo de Caldas litro", SN, 150_000, 0.3),
    botella("Ron Viejo de Caldas botella", SN, 110_000, 0.4),
    botella("Ron Viejo de Caldas media", SN, 65_000, 0.4),
    botella("Ron Viejo de Caldas Esencial litro", SN, 140_000, 0.2),
    botella("Ron Viejo de Caldas Esencial botella", SN, 100_000, 0.2),
    botella("Ron Viejo de Caldas Esencial media", SN, 65_000, 0.2),
    botella("Aguardiente Antioqueño litro", SN, 150_000, 0.6, true),
    botella("Aguardiente Antioqueño botella", SN, 110_000, 0.6, true),
    botella("Aguardiente Antioqueño media", SN, 60_000, 0.8, true),

    botella("Four Loko", TV, 25_000, 1),
    botella("Smirnoff Ice", TV, 18_000, 1),
    botella("Smirnoff Tamarindo lata", TV, 20_000, 0.5),
    botella("Cerveza nacional (Águila, Pilsen, Light)", TV, 7_000, 8, true),
    botella("Corona", TV, 12_000, 2, true),
    botella("Stella Artois", TV, 10_000, 2),
    botella("Heineken", TV, 10_000, 2),
    botella("Club Colombia", TV, 8_000, 3, true),
    botella("Monster", TV, 14_000, 0.5),
    botella("Electrolit", TV, 18_000, 0.5),
    botella("Red Bull", TV, 16_000, 0.5),
    botella("Gatorade", TV, 8_000, 1),
    botella("Coca-Cola 400 ml", TV, 6_000, 4, true),
    botella("Gaseosa Postobón 400 ml", TV, 5_000, 3, true),
    botella("Botella de agua", TV, 5_000, 2, true),
    botella("Jugo Hit 400 ml", TV, 5_000, 2),
  ],
};
