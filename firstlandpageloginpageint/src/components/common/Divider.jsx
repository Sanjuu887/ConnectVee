import React from "react";

const Divider = ({ text = "OR" }) => {
  return (
    <div className="flex items-center gap-4 my-6">
      <div className="flex-1 h-px bg-white/10"></div>
      <span className="text-white/50 text-sm font-medium">{text}</span>
      <div className="flex-1 h-px bg-white/10"></div>
    </div>
  );
};

export default Divider;
