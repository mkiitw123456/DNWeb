import { Component } from "react";

// Keep navigation and the durable save queue mounted if a lazy chunk went away
// during a release. Never force-reload while a member may be editing a draft.
export default class PageBoundary extends Component {
  state = {error:false};
  static getDerivedStateFromError() { return {error:true}; }
  render() {
    if (!this.state.error) return this.props.children;
    return <section role="alert" className="admin-panel">
      <h2>這個分頁暫時無法開啟</h2>
      <p>可以切換其他分頁或重試。若已有新版本，請先確認變更已儲存，再重新整理網站。</p>
      <div className="form-actions">
        <button onClick={()=>{
          this.props.resetModule?.();
          this.setState({error:false});
        }}>重試這個分頁</button>
        <button onClick={()=>window.location.reload()}>重新整理網站</button>
      </div>
    </section>;
  }
}
