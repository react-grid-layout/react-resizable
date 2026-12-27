import * as React from 'react';
import {DraggableCore} from 'react-draggable';
import type {ResizeHandleAxis, DefaultProps, Props, DragCallbackData, ResizeCallbackData} from './propTypes';

type HandlerName = 'onResize' | 'onResizeStart' | 'onResizeStop';
type CoreHandler = (e: React.SyntheticEvent, data: DragCallbackData) => void;

export class ResizableBase<P extends Omit<Props, 'children'> & {children?: any}, S = {}> extends React.Component<P, S> {
  static defaultProps: DefaultProps = {
    axis: 'both',
    handleSize: [20, 20],
    lockAspectRatio: false,
    minConstraints: [20, 20],
    maxConstraints: [Infinity, Infinity],
    resizeHandles: ['se'],
    transformScale: 1,
  };

  handleRefs: {[key in ResizeHandleAxis]?: React.RefObject<HTMLElement>} = {};
  lastHandleRect: DOMRect | null = null;
  slack: [number, number] | null = null;
  lastSize: {width: number; height: number} | null = null;
  private _lastAspectRatio = 0;
  private _handlers: Record<string, CoreHandler> = {};

  componentDidUpdate(prevProps: P, _prevState: S): void {
    // Locking can be toggled off and back on between two pointer moves.
    if (prevProps.lockAspectRatio && !this.props.lockAspectRatio) this._lastAspectRatio = 0;
  }

  componentWillUnmount() { this.resetData(); }
  resetData() {
    this.lastHandleRect = this.slack = this.lastSize = null;
    this._lastAspectRatio = 0;
  }
  protected _curWidth(): number { return this.props.width; }
  protected _curHeight(): number { return this.props.height; }
  protected _onAbortedStop(): void { this.resetData(); }

  protected _emitResize(handlerName: HandlerName, e: React.SyntheticEvent, data: ResizeCallbackData): void {
    const cb = this.props[handlerName];
    if (typeof cb === 'function') { (e as any).persist?.(); cb(e, data); }
  }

  runConstraints(width: number, height: number): [number, number] {
    const {minConstraints: min, maxConstraints: max, lockAspectRatio} = this.props;
    if (lockAspectRatio) {
      // A drag can pass through 0 x 0. Keep its last usable ratio until the gesture ends.
      const current = this._curWidth() / this._curHeight();
      if (Number.isFinite(current) && current > 0) this._lastAspectRatio = current;
    } else {
      this._lastAspectRatio = 0;
      if (!min && !max) return [width, height];
    }
    const ratio = this._lastAspectRatio;
    if (ratio > 0) {
      height = (width * ratio + height) / (ratio * ratio + 1);
      width = height * ratio;
    }
    const oldW = width, oldH = height;
    const [slackW, slackH] = this.slack || [0, 0];
    width += slackW;
    height += slackH;
    // Intersect both axes' bounds along the aspect line so one axis's bound cannot skew the ratio.
    const minW = min ? Math.max(min[0], min[1] * ratio) : -Infinity;
    const maxW = max ? Math.min(max[0], max[1] * ratio) : Infinity;
    if (ratio > 0 && minW <= maxW) {
      width = Math.max(minW, Math.min(maxW, width));
      height = width / ratio;
    } else {
      if (min) { width = Math.max(min[0], width); height = Math.max(min[1], height); }
      if (max) { width = Math.min(max[0], width); height = Math.min(max[1], height); }
    }
    this.slack = [slackW + (oldW - width), slackH + (oldH - height)];
    return [width, height];
  }

  resizeHandler(handlerName: HandlerName, axis: ResizeHandleAxis): CoreHandler {
    const key = `${handlerName}:${axis}`;
    if (this._handlers[key]) return this._handlers[key];
    const isWest = axis[axis.length - 1] === 'w', isNorth = axis[0] === 'n', trackRect = isWest || isNorth;

    return (this._handlers[key] = (e, {node, deltaX, deltaY}) => {
      if (handlerName === 'onResizeStart') this.resetData();
      const propAxis = this.props.axis;
      const canX = (propAxis === 'both' || propAxis === 'x') && axis !== 'n' && axis !== 's';
      const canY = (propAxis === 'both' || propAxis === 'y') && axis !== 'e' && axis !== 'w';
      if (!canX && !canY) {
        if (handlerName === 'onResizeStop') this._onAbortedStop();
        return;
      }

      // Only measure handle rect for north/west handles whose element repositions on resize.
      if (trackRect) {
        const rect = node.getBoundingClientRect();
        if (this.lastHandleRect != null) {
          if (isWest) deltaX += rect.left - this.lastHandleRect.left;
          if (isNorth) deltaY += rect.top - this.lastHandleRect.top;
        }
        this.lastHandleRect = rect;
      }
      if (isWest) deltaX = -deltaX;
      if (isNorth) deltaY = -deltaY;

      const baseW = this.lastSize ? this.lastSize.width : this._curWidth();
      const baseH = this.lastSize ? this.lastSize.height : this._curHeight();
      let [width, height] = this.runConstraints(
        baseW + (canX ? deltaX / this.props.transformScale : 0),
        baseH + (canY ? deltaY / this.props.transformScale : 0),
      );
      if (handlerName === 'onResizeStop' && this.lastSize) ({width, height} = this.lastSize);
      const changed = width !== baseW || height !== baseH;
      if (handlerName !== 'onResizeStop') this.lastSize = {width, height};
      if (handlerName !== 'onResize' || changed) this._emitResize(handlerName, e, {node, size: {width, height}, handle: axis});
      if (handlerName === 'onResizeStop') this.resetData();
    });
  }

  renderResizeHandle(handleAxis: ResizeHandleAxis, ref: React.RefObject<HTMLElement>): React.ReactNode {
    const {handle} = this.props;
    if (!handle) return <span className={`react-resizable-handle react-resizable-handle-${handleAxis}`} ref={ref as React.RefObject<HTMLSpanElement>} />;
    if (typeof handle === 'function') return handle(handleAxis, ref);
    return React.cloneElement(handle, typeof handle.type === 'string' ? {ref} : {ref, handleAxis});
  }

  protected _renderHandles(): React.ReactNode[] {
    const {draggableOpts, resizeHandles} = this.props;
    return resizeHandles.map((axis) => {
      const ref = this.handleRefs[axis] ?? (this.handleRefs[axis] = React.createRef<HTMLElement>());
      return (
        <DraggableCore
          {...(draggableOpts as any)}
          nodeRef={ref}
          key={`resizableHandle-${axis}`}
          onStop={this.resizeHandler('onResizeStop', axis) as any}
          onStart={this.resizeHandler('onResizeStart', axis) as any}
          onDrag={this.resizeHandler('onResize', axis) as any}
        >
          {this.renderResizeHandle(axis, ref)}
        </DraggableCore>
      );
    });
  }

  render(): React.ReactNode {
    const {
      children, className, draggableOpts, width, height, handle, handleSize,
      lockAspectRatio, axis, minConstraints, maxConstraints, onResize,
      onResizeStop, onResizeStart, resizeHandles, transformScale, ...p
    } = this.props;
    const cp = children.props as any;
    const style = (p as any).style && cp.style ? {...cp.style, ...(p as any).style} : (p as any).style ?? cp.style;
    const handles = this._renderHandles();
    return React.cloneElement(children, {
      ...p,
      ...(style !== undefined ? {style} : null),
      className: `${cp.className ? `${cp.className} ` : ''}${className ? `${className} ` : ''}react-resizable`,
      children: cp.children == null ? handles : [...React.Children.toArray(cp.children), ...handles],
    });
  }
}

export default class Resizable extends ResizableBase<Props, {}> {}
