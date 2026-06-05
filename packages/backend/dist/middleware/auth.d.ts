import { Request, Response, NextFunction } from 'express';
declare global {
    namespace Express {
        interface Request {
            user?: {
                user_id: string;
                email: string;
                role: 'customer' | 'owner' | 'admin';
            };
        }
    }
}
/**
 * Middleware to verify JWT token from Authorization header or cookies
 */
export declare function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<Response<any, Record<string, any>> | undefined>;
/**
 * Middleware to check if user has a specific role
 */
export declare function roleMiddleware(allowedRoles: string[]): (req: Request, res: Response, next: NextFunction) => Response<any, Record<string, any>> | undefined;
/**
 * Middleware to handle errors
 */
export declare function errorHandler(error: any, req: Request, res: Response, next: NextFunction): void;
