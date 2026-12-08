-- subscriptions.billing_period: guarda el ciclo de cobro del plan.
--
-- Hasta ahora el ciclo se deducía del monto (`amount_mxn >= 3000` = anual), y eso
-- estaba mal por dos razones:
--   1. El plan semestral cuesta $1710, así que caía del lado "mensual": se cobraba
--      cada 6 meses y solo se acreditaba 1 mes de vigencia.
--   2. Cualquier cupón baja amount_mxn, así que un anual con descuento también se
--      leía como mensual.
-- El ciclo es un atributo del plan contratado y no se puede inferir del precio.

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS billing_period text NOT NULL DEFAULT 'monthly';

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_billing_period_check;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_billing_period_check
  CHECK (billing_period IN ('monthly', 'semi_annual', 'annual'));

COMMENT ON COLUMN public.subscriptions.billing_period IS
  'Ciclo de cobro: monthly | semi_annual | annual. Fuente de verdad para avanzar next_billing_date; nunca inferir el ciclo desde amount_mxn porque los cupones lo distorsionan.';

-- Relleno de las filas existentes a partir del precio de lista. Solo es fiable
-- para quienes pagaron sin cupón, que es el caso de todas las filas actuales
-- (ninguna tiene preapproval y todas se crearon con el cobro único).
UPDATE public.subscriptions
SET billing_period = CASE
      WHEN amount_mxn >= 2500 THEN 'annual'
      WHEN amount_mxn >= 1200 THEN 'semi_annual'
      ELSE 'monthly'
    END
WHERE billing_period = 'monthly';
