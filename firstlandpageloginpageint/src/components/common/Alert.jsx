import React from "react";

const Alert = ({ message, type = "error", onClose }) => {
  const types = {
    error: "bg-red-500/10 border-red-500 text-red-400",
    success: "bg-green-500/10 border-green-500 text-green-400",
    warning: "bg-yellow-500/10 border-yellow-500 text-yellow-400",
    info: "bg-blue-500/10 border-blue-500 text-blue-400",
  };

  if (!message) return null;

  return (
    <div className={`p-4 rounded-lg border ${types[type]} mb-4`}>
      <div className="flex items-start justify-between">
        <p className="text-sm">{message}</p>
        {onClose && (
          <button
            onClick={onClose}
            className="ml-4 text-white/50 hover:text-white"
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
};

export default Alert;
