import pino from 'pino';

export const rootLogger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level(label) {
      return { level: label };
    }
  }
});

export function createChildLogger(bindings: Record<string, unknown>) {
  return rootLogger.child(bindings);
}

export function getDeliveryLogger(deliveryId: string, additional?: Record<string, unknown>) {
  return rootLogger.child({ deliveryId, correlationId: deliveryId, ...additional });
}
