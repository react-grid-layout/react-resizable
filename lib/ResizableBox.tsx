import * as React from 'react';
import {ResizableBase} from './Resizable';
import type {ResizableBoxProps, ResizeCallbackData, ResizableBoxState, ResizeHandleAxis} from './propTypes';

export default class ResizableBox extends ResizableBase<ResizableBoxProps, ResizableBoxState> {
  state: ResizableBoxState = {
    width: this.props.width, height: this.props.height,
    propsWidth: this.props.width, propsHeight: this.props.height,
  };

  private _boxRef = React.createRef<HTMLDivElement>();
  private _resizing = false;
  private _directWritten = false;
  private _activeAxis: ResizeHandleAxis | null = null;

  static getDerivedStateFromProps(props: ResizableBoxProps, state: ResizableBoxState): ResizableBoxState | null {
    const widthChanged = state.propsWidth !== props.width;
    const heightChanged = state.propsHeight !== props.height;
    return widthChanged || heightChanged
      ? {width: widthChanged ? props.width : state.width, height: heightChanged ? props.height : state.height,
        propsWidth: props.width, propsHeight: props.height}
      : null;
  }

  private _clearDrag(): void { this._resizing = this._directWritten = false; this._activeAxis = null; }
  override componentWillUnmount(): void { super.componentWillUnmount(); this._clearDrag(); }
  protected override _curWidth(): number { return this._resizing && this.lastSize ? this.lastSize.width : this.state.width; }
  protected override _curHeight(): number { return this._resizing && this.lastSize ? this.lastSize.height : this.state.height; }

  componentDidUpdate(_prevProps: ResizableBoxProps, prevState: ResizableBoxState): void {
    if (this._directWritten && (prevState.propsWidth !== this.state.propsWidth || prevState.propsHeight !== this.state.propsHeight)) {
      const el = this._boxRef.current;
      if (el) { el.style.width = `${this.state.width}px`; el.style.height = `${this.state.height}px`; }
      this._directWritten = false;
    } else if (this._activeAxis && !this.props.resizeHandles.includes(this._activeAxis)) {
      this._onAbortedStop();
    }
  }

  protected override _onAbortedStop(): void {
    const size = this._directWritten ? this.lastSize : null;
    this._clearDrag();
    if (size && (size.width !== this.state.width || size.height !== this.state.height)) this.setState(size);
    this.resetData();
  }

  protected override _emitResize(handlerName: 'onResize' | 'onResizeStart' | 'onResizeStop', e: React.SyntheticEvent, data: ResizeCallbackData): void {
    if (handlerName === 'onResize') { this.onResize(e, data); return; }
    if (handlerName === 'onResizeStart') {
      this._resizing = true;
      this._activeAxis = data.handle;
    } else {
      const wroteDirect = this._directWritten;
      this._clearDrag();
      const {width, height} = data.size;
      if (wroteDirect && (width !== this.state.width || height !== this.state.height)) this.setState({width, height});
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
    const kids = Array.isArray(children)
      ? children
      : children == null
        ? []
        : [children];
    return React.createElement(
      'div',
      {
        ...(props as React.HTMLAttributes<HTMLDivElement>),
        ref: this._boxRef,
        className: className ? `${className} react-resizable` : 'react-resizable',
        style: {...style, width: `${this.state.width}px`, height: `${this.state.height}px`},
      },
      ...kids,
      ...this._renderHandles()
    );
  }
}
