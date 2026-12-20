// Added by requireAuth after an access token has been verified.
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
      };
      // Added by requireAdmin after an admin token has been verified.
      admin?: {
        id: string;
        email: string;
      };
      // Set by validateQuery because Express 5's req.query is read-only.
      validatedQuery?: unknown;
    }
  }
}

export {};
