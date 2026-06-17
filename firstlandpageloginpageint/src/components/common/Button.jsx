import React from "react";

const Button = ({
  children,
  onClick,
  type = "button",
  variant = "primary",
  className = "",
  disabled = false,
  icon: Icon,
}) => {
  const baseStyles =
    "w-full py-3 px-4 rounded-lg font-medium transition-all duration-300 flex items-center justify-center gap-2";

  const variants = {
    primary:
      "bg-white text-black hover:bg-gray-200 hover:shadow-[0_0_20px_rgba(255,255,255,0.3)]",
    secondary:
      "border border-white/20 text-white hover:bg-white/10 hover:border-white/40",
    oauth:
      "bg-white/5 text-white border border-white/20 hover:bg-white/10 hover:border-white/40 hover:shadow-[0_0_15px_rgba(255,255,255,0.1)]",
    danger: "bg-red-500 text-white hover:bg-red-600",
  };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`${baseStyles} ${variants[variant]} ${disabled ? "opacity-50 cursor-not-allowed" : ""} ${className}`}
    >
      {Icon && <Icon className="w-5 h-5" />}
      {children}
    </button>
  );
};

export default Button;
