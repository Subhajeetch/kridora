import type { ImageUploadKind } from "@kridora/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  optimizeImageFile,
  type OptimizedImageResult,
  type OptimizeImageOptions,
} from "@/lib/image-optimize";

export interface UseOptimizeImageReturn {
  optimizing: boolean;
  result: OptimizedImageResult | null;
  error: string | null;
  optimize: (
    file: File,
    optionsOrKind?: OptimizeImageOptions | ImageUploadKind,
  ) => Promise<OptimizedImageResult | null>;
  reset: () => void;
}

/**
 * React hook for client-side image resizing, cropping, and WebP compression
 * before uploading to Cloudflare R2.
 */
export function useOptimizeImage(): UseOptimizeImageReturn {
  const [optimizing, setOptimizing] = useState(false);
  const [result, setResult] = useState<OptimizedImageResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const callIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reset = useCallback(() => {
    callIdRef.current += 1;
    setOptimizing(false);
    setResult(null);
    setError(null);
  }, []);

  const optimize = useCallback(
    async (
      file: File,
      optionsOrKind: OptimizeImageOptions | ImageUploadKind = "general",
    ): Promise<OptimizedImageResult | null> => {
      const id = ++callIdRef.current;
      setOptimizing(true);
      setError(null);

      try {
        const optimized = await optimizeImageFile(file, optionsOrKind);
        if (!mountedRef.current || callIdRef.current !== id) {
          return null;
        }
        setResult(optimized);
        setOptimizing(false);
        return optimized;
      } catch (err) {
        if (!mountedRef.current || callIdRef.current !== id) {
          return null;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Could not optimize the selected image.";
        setError(message);
        setOptimizing(false);
        return null;
      }
    },
    [],
  );

  return {
    optimizing,
    result,
    error,
    optimize,
    reset,
  };
}
