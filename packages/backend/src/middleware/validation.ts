import { Request, Response, NextFunction } from 'express';
import { ZodError, ZodSchema } from 'zod';

export const validateRequest = (schema: ZodSchema) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = await schema.parseAsync(req.body);
      // Replace body with parsed (cleaned/defaulted) values
      req.body = parsed;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        // Use .issues which is always populated (unlike .errors which can be empty)
        const formattedErrors = error.issues.map((err) => ({
          field: err.path.join('.'),
          message: err.message,
        }));
        
        console.warn('[Validation] Request rejected:', JSON.stringify(formattedErrors));
        
        return res.status(400).json({
          error: 'Validation failed',
          details: formattedErrors,
        });
      }
      console.error('[Validation] Unexpected error:', error);
      return res.status(500).json({ error: 'Internal validation error' });
    }
  };
};
