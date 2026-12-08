import React, { useState } from "react";

const ProductImage = ({ src, alt = "Product", className = "", loading = "lazy" }) => {
  const [failedSrc, setFailedSrc] = useState(null);

  if (!src || failedSrc === src) {
    return (
      <div
        role="img"
        aria-label={`${alt} image unavailable`}
        className={`flex items-center justify-center bg-[#f0f1f5] text-sm text-gray-500 ${className}`}
      >
        Image unavailable
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
};

export default ProductImage;