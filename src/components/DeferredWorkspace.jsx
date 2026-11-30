import React, { lazy, Suspense } from "react";
import { createWorkspaceLoader, isWorkspaceAssetError } from "../workspaceAssetRecovery.mjs";
import "./listPagination.css";

export function deferredWorkspace(load) {
  const loadWorkspace = createWorkspaceLoader(load);
  return class DeferredWorkspace extends React.Component {
    state = { error: null, Workspace: lazy(loadWorkspace) };

    static getDerivedStateFromError(error) {
      if (!isWorkspaceAssetError(error)) throw error;
      return { error };
    }

    retry = () => this.setState({ error: null, Workspace: lazy(loadWorkspace) });

    render() {
      const { error, Workspace } = this.state;
      const props = this.props;
      if (error) {
        const cn = props.lang === "Cn";
        const expired = error.reason === "preview";
        const updated = error.reason === "updated";
        return (
          <div className="workspace-loading workspace-recovery" role="alert">
            <p>
              {expired
                ? cn
                  ? "預覽訪問已到期。請在新分頁重新輸入預覽密碼，完成後回到此頁重試。"
                  : "Preview access has expired. Re-enter the preview password in a new tab, then return here and retry."
                : updated
                  ? cn
                    ? "工作區資源需要重新載入。請先保留未儲存的內容，再重新整理頁面。"
                    : "Workspace resources need to be reloaded. Keep any unsaved work before refreshing the page."
                  : cn
                    ? "工作區暫時未能載入，請檢查連線後重試。"
                    : "The workspace could not be loaded. Check your connection and retry."}
            </p>
            <div className="workspace-recovery-actions">
              {expired && (
                <a className="btn-premium" href="/__preview/" target="_blank" rel="noopener noreferrer">
                  {cn ? "重新驗證預覽訪問" : "Re-enter preview password"}
                </a>
              )}
              {updated ? (
                <button className="btn-secondary" type="button" onClick={() => window.location.reload()}>
                  {cn ? "重新整理頁面" : "Refresh page"}
                </button>
              ) : (
                <button className="btn-secondary" type="button" onClick={this.retry}>
                  {cn ? "重試" : "Retry"}
                </button>
              )}
            </div>
          </div>
        );
      }
      return (
        <Suspense
          fallback={
            <div className="workspace-loading" role="status">
              {props.lang === "Cn" ? "正在打开工作区…" : "Opening workspace…"}
            </div>
          }
        >
          <Workspace {...props} />
        </Suspense>
      );
    }
  };
}
