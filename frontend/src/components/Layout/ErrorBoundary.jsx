import React from "react";

// Keeps one broken page from blanking the whole marketplace.
export default class ErrorBoundary extends React.Component {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error, info) {
    console.error("UI error:", error, info?.componentStack);
  }
  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-center px-6">
        <h1 className="text-[28px] font-[600] text-[#000000b1]">Something went wrong</h1>
        <p className="mt-2 text-[#00000080]">Please refresh the page. If the problem continues, try again later.</p>
        <button className="mt-6 px-6 py-3 rounded bg-black text-white" onClick={() => window.location.assign("/")}>
          Back to home
        </button>
      </div>
    );
  }
}
