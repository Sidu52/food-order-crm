"use client";

import { useState } from "react";
import { getInitials, getProductMonogramGradient } from "./customerUtils";

interface DishImageProps {
  name: string;
  imageUrl?: string;
  className?: string;
  textSizeClass?: string;
}

export function DishImage({
  name,
  imageUrl,
  className = "h-16 w-16 rounded-xl",
  textSizeClass = "text-base",
}: DishImageProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const trimmedUrl = imageUrl?.trim();
  const showImage = Boolean(trimmedUrl && failedUrl !== trimmedUrl);

  if (showImage && trimmedUrl) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden bg-slate-100 dark:bg-slate-800 ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={trimmedUrl}
          alt={name}
          loading="lazy"
          onError={() => setFailedUrl(trimmedUrl)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`shrink-0 flex items-center justify-center bg-gradient-to-br font-bold tracking-tight select-none ${getProductMonogramGradient(name)} ${className}`}
    >
      <span className={textSizeClass}>{getInitials(name)}</span>
    </div>
  );
}
