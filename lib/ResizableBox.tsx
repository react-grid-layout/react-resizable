import * as React from 'react';
import Resizable from './Resizable';
import type {ResizableBoxProps, ResizeCallbackData, ResizableBoxState} from './propTypes';

export default class ResizableBox extends Resizable<ResizableBoxProps, ResizableBoxState> {
  state: ResizableBoxState = {
    width: this.props.width,
    height: this.props.height,
    propsWidth: this.props.width,
    propsHeight: this.props.height,
  };

  private _boxRef = React.createRef<HTMLDivElement>();
  private _resizing = false;
  private _directWritten = false;

  static getDerivedStateFromProps(props: ResizableBoxProps, state: ResizableBoxState): ResizableBoxState | null {
    return state.propsWidth !== props.width || state.propsHeight !== props.height
      ? {width: props.width, height: props.height, propsWidth: props.width, propsHeight: props.height}
      : null;
  }

  override componentWillUnmount(): void { super.componentWillUnmount(); this._resizing = this._directWritten = false; }

  componentDidUpdate(_prevProps: ResizableBoxProps, prevState: ResizableBoxState): void {
    if (!this._directWritten) return;
    if (prevState.propsWidth !== this.state.propsWidth || prevState.propsHeight !== this.state.propsHeight) {
      const el = this._boxRef.current;
      if (el) { el.style.width = `${this.state.width}px`; el.style.height = `${this.state.height}px`; }
      if (this.lastSize) this.lastSize = {width: this.state.width, height: this.state.height};
      this._directWritten = false;
    }
  }

  protected override _curWidth(): number { return this.state.width; }
  protected override _curHeight(): number { return this.state.height; }

  protected override _emitResize(handlerName: 'onResize' | 'onResizeStart' | 'onResizeStop', e: React.SyntheticEvent, data: ResizeCallbackData): void {
    if (handlerName === 'onResize') { this.onResize(e, data); return; }
    if (handlerName === 'onResizeStart') {
      this._resizing = true;
    } else {
      this._resizing = this._directWritten = false;
      const {width, height} = data.size;
      if (width !== this.state.width || height !== this.state.height) this.setState({width, height});
    }
    super._emitResize(handlerName, e, data);
  }

  onResize = (e: React.SyntheticEvent, data: ResizeCallbackData): void => {
    const {size} = data;
    const el = this._resizing ? this._boxRef.current : null;
    if (el) {
      el.style.width = `${size.width}px`;
      el.style.height = `${size.height}px`;
      this._directWritten = true;
      super._emitResize('onResize', e, data);
      return;
    }
    if (this.props.onResize) {
      (e as any).persist?.();
      this.setState(size, () => this.props.onResize && this.props.onResize(e, data));
    } else {
      this.setState(size);
    }
  };

  override render(): React.ReactNode {
    const {
      handle, handleSize, onResize, onResizeStart, onResizeStop, draggableOpts,
      minConstraints, maxConstraints, lockAspectRatio, axis, width, height,
      resizeHandles, style, transformScale, className, children, ...props
    } = this.props;
    return (
      <div
        {...(props as React.HTMLAttributes<HTMLDivElement>)}
        ref={this._boxRef}
        className={className ? `${className} react-resizable` : 'react-resizable'}
        style={{...style, width: `${this.state.width}px`, height: `${this.state.height}px`}}
      >
        {children}
        {this._renderHandles()}
      </div>
    );
  }
}
