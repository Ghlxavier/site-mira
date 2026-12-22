-- Vagas dos cupons com limite de usos (uma linha por pedido que usou o cupom)
CREATE TABLE IF NOT EXISTS cupom_usos (
  ref TEXT PRIMARY KEY,
  cupom TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reservado', -- reservado | pago
  whatsapp TEXT NOT NULL,
  ordem TEXT,
  criado INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cupom_usos_cupom ON cupom_usos (cupom);
