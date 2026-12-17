import { useId, useRef, useState, useLayoutEffect, type CSSProperties, type ReactNode } from 'react'
import { noun } from './model/comparison'
import { Minus, Plus, Rotate3D, Scan, Undo2 } from 'lucide-react'
import type { Trace } from './model/decoder'
import type { Choice } from './model/distribution'
import { chapters, intensity, question, rowPeak, short, windowIndices } from './journey'
import { percent, visible } from './utils'
type SceneProps = {
  chapter: number
  trace: Trace
  words: string[]
  ids: number[]
  labels: string[]
  choices: Choice[]
  reveal: boolean
  done: boolean
  lion: boolean
  select: (i: number) => void
  chooseLayer: (layer: number) => void
  go: (index: number) => void
  append: (id: number) => void
  pause: () => void
}
const mint = 'var(--mint)',
  violet = 'var(--c1)',
  gold = 'var(--c2)',
  blue = 'var(--c3)'
const colorOf = (i: number) => 'var(--c' + (i % 8) + ')'
const mid = 380
const count = (n: number) => Array.from({ length: n }, (_, i) => i)
const mix = (c: string, amount: number) => 'color-mix(in srgb, ' + c + ' ' + amount + '%, var(--j-base))'
const point = (x: number, y: number) => x.toFixed(2) + ',' + y.toFixed(2)
type Camera = { yaw: number; pitch: number }
type DrawProps = SceneProps & { camera: Camera }
// Orthographic projection. Batch the cells into six brightness bands per plane.
function Plane({
  x = mid,
  y,
  width,
  depth,
  height = 11,
  color,
  data,
  camera,
  cols = 16,
  rows = 6,
  segments = 1,
  active = false,
}: {
  x?: number
  y: number
  width: number
  depth: number
  height?: number
  color: string
  data: Float32Array
  camera: Camera
  cols?: number
  rows?: number
  segments?: number
  active?: boolean
}) {
  const u = Math.cos(camera.yaw),
    w = -Math.sin(camera.yaw),
    v = -w * camera.pitch,
    z = u * camera.pitch
  const X = x - (u * width) / 2 - (w * depth) / 2,
    Y = y - (v * width) / 2 - (z * depth) / 2
  const p = (i: number, j: number, h = 0) => point(X + u * i + w * j, Y + v * i + z * j + h)
  const paths = Array<string>(6).fill('')
  const dx = width / cols,
    dz = depth / rows
  const n = Math.min(rows * cols, data.length)
  let max = 0
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(data[i]))
  for (let i = 0; i < n; i++) {
    const cell = i % cols,
      gap = segments > 1 && cell % (cols / segments) === 0 ? 2 : 0.65
    paths[intensity(data[i], max)] +=
      'M' +
      point(dx * cell + gap, dz * Math.floor(i / cols) + 0.8) +
      'h' +
      (dx - 2 * gap).toFixed(2) +
      'v' +
      (dz - 1.6).toFixed(2) +
      'h-' +
      (dx - 2 * gap).toFixed(2) +
      'Z'
  }
  return (
    <g strokeLinejoin="round">
      <polygon
        points={[p(0, depth), p(width, depth), p(width, depth, height), p(0, depth, height)].join(' ')}
        fill={mix(color, 27)}
        stroke={mix(color, 77)}
      />
      <polygon
        points={[p(width, 0), p(width, depth), p(width, depth, height), p(width, 0, height)].join(' ')}
        fill={mix(color, 14)}
        stroke={mix(color, 65)}
      />
      {count(segments).map((i) => (
        <path
          key={i}
          stroke={color}
          opacity=".6"
          d={'M' + p((i * width) / segments, depth) + 'v' + height}
        />
      ))}
      <g transform={'matrix(' + [u, v, w, z, X, Y].join(' ') + ')'}>
        <rect
          width={width}
          height={depth}
          fill={mix(color, 10)}
          stroke={color}
          strokeWidth={active ? 2 : 1.15}
          vectorEffect="non-scaling-stroke"
        />
        {paths.map((d, i) => d && <path key={i} d={d} fill={color} opacity={0.1 + i * 0.17} />)}
      </g>
      <path
        d={'M' + p(0, depth) + 'L' + p(width, depth) + 'L' + p(width, 0)}
        stroke={color}
        strokeWidth={active ? 2 : 1}
        fill="none"
      />
    </g>
  )
}
function Link({
  from,
  to,
  color = mint,
  size = 1.7,
  pulse = false,
  opacity = 1,
}: {
  from: [number, number]
  to: [number, number]
  color?: string
  size?: number
  pulse?: boolean
  opacity?: number
}) {
  const [x, y] = from,
    [a, b] = to,
    c = (b + y) / 2
  const d = 'M' + point(x, y) + 'C' + point(x, c) + ' ' + point(a, c) + ' ' + point(a, b)
  return (
    <g fill="none" stroke={color} opacity={opacity} strokeLinecap="round">
      <path d={d} strokeWidth={size} opacity={pulse ? 0.48 : 0.72} />
      {pulse && <path d={d} strokeWidth={size + 0.8} pathLength="100" className="j-pulse" />}
    </g>
  )
}
function Hit({ run, name, children }: { run?: () => void; name: string; children: ReactNode }) {
  return run ? (
    <g
      className="j-hit"
      role="button"
      tabIndex={0}
      aria-label={name}
      onClick={run}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          run()
        }
      }}
    >
      <title>{name}</title>
      {children}
    </g>
  ) : (
    <g>{children}</g>
  )
}
function Tag({
  x,
  y,
  text,
  color = mint,
  width = 112,
  run,
  name = text,
  active = false,
  small = false,
}: {
  x: number
  y: number
  text: string
  color?: string
  width?: number
  run?: () => void
  name?: string
  active?: boolean
  small?: boolean
}) {
  const h = small ? 31 : 38
  return (
    <Hit run={run} name={name}>
      <g transform={'translate(' + point(x, y) + ')'}>
        <rect
          x={-width / 2}
          y={-h / 2}
          rx={7}
          width={width}
          height={h}
          stroke={color}
          strokeOpacity={active ? 1 : 0.53}
          fill={mix(color, active ? 26 : 9)}
          strokeWidth={active ? 1.8 : 1}
        />
        <text className={small ? 'j-small-label' : 'j-label'} textAnchor="middle" y="5.5" fill={color}>
          {text}
        </text>
      </g>
    </Hit>
  )
}
function Caption({
  y,
  name,
  color,
  chapter,
  go,
  left = true,
  depth = 130,
}: {
  y: number
  name: string
  color: string
  chapter: number
  go: (i: number) => void
  left?: boolean
  depth?: number
}) {
  const sign = left ? -1 : 1,
    dot = mid + depth * sign
  return (
    <Hit run={() => go(chapter)} name={'Open ' + chapters[chapter]}>
      <path
        d={
          'M' +
          dot +
          ' ' +
          y +
          'h' +
          sign * 32 +
          'l' +
          sign * 12 +
          ' ' +
          sign * 10 +
          'H' +
          (left ? 62 : 698)
        }
        stroke={color}
        opacity=".68"
        fill="none"
      />
      <circle cx={dot} cy={y} r={3.3} fill={color} />
      <text
        x={left ? 62 : 698}
        y={y + sign * 10 - 10}
        textAnchor={left ? 'start' : 'end'}
        className="j-caption"
        fill={color}
      >
        {name}
      </text>
    </Hit>
  )
}
function pathBundle(a: number, b: number, color: string, wide = 200) {
  return count(9).map((i) => (
    <Link
      key={i}
      from={[mid + (wide * (i - 4)) / 8, a]}
      to={[mid + (wide * (i - 4)) / 9, b]}
      size={i === 4 ? 2.8 : 1.3}
      color={color}
      pulse={i % 2 === 0}
      opacity={i === 4 ? 1 : 0.45}
    />
  ))
}
function Overview({ trace: t, words, camera, go }: DrawProps) {
  const { block, at, headRows, layerSamples } = t
  const n = headRows.length
  // Each vertical pair of columns shows the first 12 mixed values from one head.
  const heads = block.mixed.length / 64
  const mixed = Float32Array.from({ length: heads * 12 }, (_, i) => {
    const col = i % (2 * heads)
    return block.mixed[Math.floor(col / 2) * 64 + 2 * Math.floor(i / (2 * heads)) + (col % 2)]
  })
  const shallow = { ...camera, pitch: camera.pitch * 0.73 }
  const thin = { ...camera, pitch: camera.pitch * 0.25 }
  return (
    <>
      {pathBundle(94, 162, blue)}
      {pathBundle(168, 241, violet)}
      {pathBundle(241, 328, gold)}
      <Link from={[mid, 40]} to={[mid, 99]} pulse size={4} />
      <Link from={[mid, 353]} to={[mid, 400]} pulse size={4} />
      <g strokeWidth={2} fill="none">
        <path
          d="M306 114 H213 Q201 114 201 126 V181 Q201 193 213 193 H353"
          stroke={blue}
          strokeDasharray="5 5"
        />
        <path
          d="M429 192 H566 Q578 192 578 204 V259 Q578 271 566 271 H439"
          stroke={violet}
          strokeDasharray="5 5"
        />
        <circle cx="201" cy="193" r="10" fill="var(--j-base)" stroke={blue} />
        <path d="M196 193h10m-5 -5v10" stroke={blue} />
        <circle cx="578" cy="271" r="10" fill="var(--j-base)" stroke={violet} />
        <path d="M573 271h10m-5 -5v10" stroke={violet} />
      </g>
      <Tag
        x={mid}
        y={27}
        text={short(words[at])}
        width={145}
        run={() => go(1)}
        name="Follow this token"
      />
      <Hit name="Look up embeddings" run={() => go(2)}>
        <Plane
          y={91}
          width={244}
          depth={103}
          camera={shallow}
          color={blue}
          data={t.firstInput}
          segments={4}
        />
      </Hit>
      <Hit name="See how the heads mix information" run={() => go(4)}>
        <Plane
          y={164}
          width={303}
          depth={102}
          camera={shallow}
          color={violet}
          data={mixed}
          segments={heads}
          cols={heads * 2}
          active
        />
      </Hit>
      <Hit name="See the refine step" run={() => go(5)}>
        <Plane
          y={239}
          width={336}
          depth={99}
          camera={shallow}
          color={gold}
          data={block.activated}
          cols={32}
          segments={8}
        />
      </Hit>
      <Hit name={'See all ' + n + ' layers'} run={() => go(6)}>
        {count(n).map((i) => (
          <Plane
            key={i}
            y={295 + (i * 63) / (n - 1)}
            width={225}
            depth={66}
            height={4}
            camera={thin}
            color={i === t.layer ? mint : i % 2 ? blue : violet}
            data={layerSamples[i]}
            active={i === t.layer}
            rows={3}
            cols={12}
          />
        ))}
      </Hit>
      <Tag
        x={mid}
        y={412}
        text={t.maskAt === undefined ? 'Next token' : 'Fill blank'}
        width={160}
        active
        run={() => go(7)}
        name="See the model’s guesses"
      />
      <g className="j-beacon" aria-hidden="true" pointerEvents="none">
        <circle cx={mid} cy="51" r="12" fill={mint} opacity=".19" />
        <circle cx={mid} cy="51" r="5.2" fill={mint} stroke="white" strokeWidth="1.3" />
      </g>
      <Caption y={32} left={false} depth={76} color={mint} name="Tokens" chapter={1} go={go} />
      <Caption y={96} color={blue} name="Embeddings" chapter={2} go={go} />
      <Caption y={165} left={false} depth={158} color={violet} name="Attention" chapter={4} go={go} />
      <Caption y={244} depth={161} color={gold} name="Refine" chapter={5} go={go} />
      <Caption
        y={326}
        depth={128}
        left={false}
        color={violet}
        name={n + ' layers'}
        chapter={6}
        go={go}
      />
      <Caption y={414} depth={86} color={mint} name="Output" chapter={7} go={go} />
    </>
  )
}
function Split({ ids, words, trace: t, select, camera }: DrawProps) {
  const items = windowIndices(ids.length, t.at, t.at, 6)
  const space = Math.min(145, 678 / items.length)
  return (
    <>
      <CaptionText x={mid} y={43} title="Text pieces" color={mint} />
      {items.map((idx, k) => {
        const x = mid + space * (k - (items.length - 1) / 2)
        const c = colorOf(idx),
          active = t.at === idx
        return (
          <g key={idx}>
            <Link from={[x, 115]} to={[x, 245]} color={c} size={active ? 4 : 1.8} pulse={active} />
            <Link
              from={[x, 280]}
              to={[mid + (x - mid) * 0.7, 359]}
              color={c}
              size={active ? 2.6 : 1.3}
              pulse={active}
            />
            <Tag
              x={x}
              y={98}
              text={short(visible(words[idx]), Math.floor((space - 24) / 10))}
              width={space - 10}
              color={c}
              active={active}
              run={() => select(idx)}
              name={'Token ' + (idx + 1) + ' ' + visible(words[idx])}
            />
            <Tag
              x={x}
              y={261}
              text={String(ids[idx])}
              width={Math.min(94, space - 20)}
              color={c}
              active={active}
              run={() => select(idx)}
              name={'ID ' + ids[idx]}
            />
          </g>
        )
      })}
      <Tag
        x={mid}
        y={180}
        width={205}
        color={blue}
        text={t.maskAt !== undefined ? 'WordPiece' : 'Byte-level BPE'}
      />
      <text x={mid} y="226" textAnchor="middle" className="j-micro">
        TOKEN IDs
      </text>
      <Plane
        width={418}
        depth={86}
        y={349}
        color={blue}
        rows={4}
        cols={32}
        segments={8}
        data={t.token}
        camera={{ ...camera, pitch: camera.pitch * 0.64 }}
      />
      <CaptionText x={mid} y={425} color={blue} title={'Token table · selected row ' + ids[t.at]} />
    </>
  )
}
function Embeddings({ trace: t, words, camera }: DrawProps) {
  const arrays = [t.token, t.position, ...(t.segment ? [t.segment] : [])]
  const colors = [mint, blue, violet]
  const pieces = [short(words[t.at]), 'Position ' + (t.at + 1), 'Sentence A']
  return (
    <>
      {arrays.map((data, i) => {
        const x = mid + (i - (arrays.length - 1) / 2) * (t.segment ? 222 : 330)
        return (
          <g key={i}>
            <Link from={[x, 123]} to={[mid, 217]} pulse size={3} color={colors[i]} />
            <Tag x={x} y={39} text={pieces[i]} width={158} color={colors[i]} />
            <Plane
              x={x}
              y={122}
              width={t.segment ? 155 : 219}
              depth={97}
              data={data}
              color={colors[i]}
              camera={camera}
            />
          </g>
        )
      })}
      <Link from={[mid, 233]} to={[mid, 329]} pulse size={3.5} />
      <Tag
        x={mid}
        y={222}
        color={gold}
        width={t.segment ? 215 : 168}
        text={t.segment ? 'Add + normalize' : 'Add together'}
      />
      <Plane
        width={376}
        depth={136}
        y={321}
        color={mint}
        cols={24}
        rows={8}
        segments={4}
        data={t.firstInput}
        camera={camera}
        active
      />
      <CaptionText x={mid} y={427} color={mint} title={t.token.length + ' numbers for one piece'} />
    </>
  )
}
function Connections({ trace: t, words, camera, chapter, reveal, select, lion }: DrawProps) {
  const quiz = chapter === 3,
    hidden = quiz && !reveal
  const { at, layer, head, matrix } = t
  const row = matrix[at]
  const target = quiz ? question(t, words).target : rowPeak(row)
  const pieces = windowIndices(
      words.length,
      at,
      target,
      7,
      lion ? [noun, 5, question(t, words).target] : [],
    ),
    gap = Math.min(149, 695 / pieces.length)
  const max = Math.max(...row)
  return (
    <>
      <text x={mid} y={34} className="j-caption" textAnchor="middle" fill={violet}>
        {quiz ? 'Which clues are available?' : 'Layer ' + (layer + 1) + '  ·  Head ' + (head + 1)}
      </text>
      {pieces.map((idx, i) => {
        const x = mid + gap * (i - (pieces.length - 1) / 2),
          visible = idx < row.length,
          color = colorOf(idx)
        const weight = row[idx] || 0,
          line = quiz ? 2.3 : 1.2 + (8 * weight) / max
        return (
          <g key={idx}>
            <g opacity={hidden || visible ? 1 : 0.35}>
              <Tag
                x={x}
                y={100}
                text={short(words[idx], Math.floor((gap - 22) / 10))}
                color={color}
                active={idx === at || target === idx || (lion && idx === noun)}
                width={gap - 9}
                run={() => select(idx)}
                name={'Follow position ' + (idx + 1) + ' ' + words[idx]}
              />
              <text x={x} y={70} textAnchor="middle" className="j-micro">
                {idx + 1}
              </text>
            </g>
            {hidden ? (
              <path d={'M' + x + ' 124v55'} stroke={color} strokeWidth="1.7" strokeDasharray="4 6" />
            ) : visible ? (
              <Link
                from={[x, 164]}
                to={[mid + (x - mid) * 0.22, 281]}
                size={line}
                color={color}
                pulse={quiz || weight > max * 0.25}
                opacity={quiz ? 1 : 0.65 + (weight / max) * 0.35}
              />
            ) : (
              <path
                d={'M' + (x - 7) + ' 177l14 14m0 -14l-14 14'}
                fill="none"
                stroke="var(--muted)"
                strokeWidth="2"
              />
            )}
            <text
              x={x}
              y={hidden ? 209 : 149}
              textAnchor="middle"
              className="j-label"
              fill={hidden || visible ? color : 'var(--muted)'}
            >
              {hidden ? '?' : !visible ? 'hidden' : quiz ? 'visible' : percent(weight)}
            </text>
          </g>
        )
      })}
      <Link from={[mid, 300]} to={[mid, 381]} color={violet} size={3.5} pulse={!hidden} />
      {quiz ? (
        <Tag
          x={mid}
          y={276}
          text={
            hidden
              ? 'Can it use ' + short(words[target], 12) + '?'
              : t.maskAt === undefined
                ? 'Only up to here'
                : 'Both directions'
          }
          color={violet}
          width={300}
        />
      ) : (
        <Plane
          y={281}
          width={282}
          depth={118}
          rows={4}
          cols={16}
          data={t.block.mixed.subarray(head * 64, head * 64 + 64)}
          color={violet}
          camera={camera}
          active
        />
      )}
      <Tag x={mid} y={384} text={short(words[at], 15)} color={colorOf(at)} width={204} active />
      <text x={mid} y={428} className="j-micro" textAnchor="middle">
        {words.length > pieces.length
          ? 'SHOWING ' + pieces.length + ' OF ' + words.length + ' POSITIONS'
          : 'FOLLOWING POSITION ' + (at + 1)}
      </text>
    </>
  )
}
function Refine({ trace: t, camera }: DrawProps) {
  const { residual, activated, output } = t.block
  return (
    <>
      <Link from={[mid, 80]} to={[mid, 215]} pulse size={3} color={gold} />
      <Link from={[mid, 220]} to={[mid, 369]} pulse size={3} color={gold} />
      <path
        d="M273 81 H101 Q80 81 80 102 V342 Q80 364 103 364 H241"
        fill="none"
        stroke={mint}
        strokeWidth="2.6"
        strokeDasharray="6 6"
      />
      <circle cx="80" cy="217" r="18" fill="var(--j-base)" stroke={mint} />
      <path d="M71 217h18m-9 -9v18" stroke={mint} strokeWidth="2.4" />
      <text
        x="53"
        y="220"
        textAnchor="middle"
        transform="rotate(-90 53 220)"
        className="j-label"
        fill={mint}
      >
        Keep the input
      </text>
      <Plane y={76} width={236} depth={98} camera={camera} data={residual} color={violet} />
      <Plane
        y={211}
        width={446}
        depth={142}
        camera={{ ...camera, pitch: camera.pitch * 0.79 }}
        data={activated}
        rows={8}
        cols={36}
        color={gold}
        active
      />
      <Plane y={359} width={236} depth={98} camera={camera} data={output} color={mint} />
      <CaptionText x={mid} y={23} title={'After attention · ' + residual.length} color={violet} />
      <Tag
        x={mid}
        y={301}
        text={activated.length.toLocaleString('en-US') + ' hidden values'}
        color={gold}
        width={219}
        small
      />
      <CaptionText x={mid} y={434} title={'Updated piece · ' + output.length} color={mint} />
    </>
  )
}
function CaptionText({ x, y, title, color }: { x: number; y: number; title: string; color: string }) {
  return (
    <text x={x} y={y} textAnchor="middle" className="j-caption" fill={color}>
      {title}
    </text>
  )
}
function Stack({ trace: t, words, chooseLayer, camera }: DrawProps) {
  const n = t.layerSamples.length
  const active = t.layer
  const heights = count(n).map(
    (i) => 55 + i * (n === 4 ? 90 : 24) + (i >= active ? 35 : 0) + (i > active ? 34 : 0),
  )
  return (
    <>
      <Link from={[mid, 19]} to={[mid, 415]} size={4} pulse />
      {heights.map((y, i) => {
        const on = active === i
        const color = on ? mint : i % 2 ? violet : blue
        const x = i % 2 ? 604 : 138
        return (
          <Hit key={i} run={() => chooseLayer(i)} name={'Inspect layer ' + (i + 1)}>
            <rect x="80" y={y - 11} width="600" height="23" fill="transparent" />
            <Plane
              y={y}
              depth={on ? 107 : 74}
              width={on ? 359 : 300}
              camera={{ ...camera, pitch: camera.pitch * (on ? 0.65 : 0.32) }}
              height={on ? 13 : 7}
              data={t.layerSamples[i]}
              color={color}
              active={on}
            />
            <path
              d={
                'M' +
                (x + (i % 2 ? -33 : 43)) +
                ' ' +
                y +
                'H' +
                (mid + (i % 2 ? 1 : -1) * (on ? 172 : 141))
              }
              fill="none"
              stroke={color}
              opacity=".65"
            />
            <text x={x} y={y + 4} className="j-label" textAnchor="middle" fill={color}>
              {'L' + String(i + 1).padStart(2, '0')}
            </text>
          </Hit>
        )
      })}
      <Tag
        x={mid}
        y={422}
        text={short(words[t.at], 12) + ' · layer ' + (active + 1)}
        width={269}
        active
        small
      />
    </>
  )
}
function OutputScene({ trace: t, words, choices, labels, append, done, camera }: DrawProps) {
  const from = t.maskAt ?? words.length - 1
  const top = choices.slice(0, 4)
  if (done)
    return (
      <>
        <Plane
          y={160}
          width={304}
          depth={116}
          color={mint}
          camera={camera}
          data={t.readout}
          cols={24}
          segments={6}
        />
        <Link from={[mid, 201]} to={[mid, 298]} pulse size={3.7} />
        <Tag x={mid} y={309} width={245} text="End of this run" active />
      </>
    )
  return (
    <>
      <Tag x={mid} y={32} color={colorOf(from)} text={short(words[from], 16)} width={219} active />
      <Link from={[mid, 52]} to={[mid, 127]} pulse size={3.6} />
      <Plane
        y={124}
        width={304}
        depth={116}
        color={mint}
        camera={camera}
        data={t.readout}
        cols={24}
        segments={6}
      />
      <Link from={[mid, 157]} to={[mid, 234]} pulse size={3.7} />
      {top.map((c, i) => {
        const x = mid + (i - (top.length - 1) / 2) * 169
        return (
          <g key={c.id}>
            <Link
              from={[mid, 231]}
              to={[x, 348]}
              size={1.3 + (5.5 * c.p) / top[0].p}
              color={i === 0 ? mint : blue}
              pulse={i === 0}
            />
            <Tag
              x={x}
              y={357}
              width={151}
              text={short(labels[c.id], 11)}
              run={() => append(c.id)}
              color={i === 0 ? mint : blue}
              active={i === 0}
              name={(t.maskAt === undefined ? 'Add ' : 'Fill with ') + labels[c.id]}
            />
            <text x={x} y="406" textAnchor="middle" className="j-caption" fill={i === 0 ? mint : blue}>
              {percent(c.p)}
            </text>
          </g>
        )
      })}
      <Tag
        x={mid}
        y={230}
        width={274}
        text={labels.length.toLocaleString('en-US') + ' scores → chances'}
        color={violet}
      />
    </>
  )
}
const scenes = [Overview, Split, Embeddings, Connections, Connections, Refine, Stack, OutputScene]
const focusPoints = [226, 35, 91, 151, 166, 238, 320, 402]
export function JourneyScene(props: SceneProps) {
  const [turn, setTurn] = useState(0)
  const [tilt, setTilt] = useState(0)
  const [zoom, setZoom] = useState(1)
  const origin = useRef<{ x: number; y: number; turn: number; tilt: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const svg = useRef<SVGSVGElement>(null)
  const gridId = useId().replace(/:/g, '')
  const Scene = scenes[props.chapter]
  const flat = props.chapter === 3
  useLayoutEffect(() => {
    setZoom(1)
  }, [props.chapter])
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
  const view: Camera = { yaw: 0.55 + turn, pitch: 0.3 + tilt }
  const stop = () => {
    origin.current = null
    setDragging(false)
  }
  function home() {
    setZoom(1)
    setTilt(0)
    setTurn(0)
  }
  return (
    <div className="j-scene">
      <div className="j-frame">
        <span>
          {flat ? (
            'Select a piece'
          ) : (
            <>
              <Rotate3D size={16} /> <span>Drag to rotate</span>
            </>
          )}
        </span>
        <div className="j-tools">
          <button
            title="Zoom out"
            aria-label="Zoom out"
            disabled={zoom <= 0.8}
            onClick={() => setZoom((z) => Math.max(0.8, z - 0.2))}
          >
            <Minus size={15} />
          </button>
          <button title="Reset view" aria-label="Reset view" onClick={home}>
            <Scan size={15} />
          </button>
          <button
            title="Zoom in"
            aria-label="Zoom in"
            disabled={zoom >= 1.6}
            onClick={() => setZoom((z) => Math.min(1.6, z + 0.2))}
          >
            <Plus size={15} />
          </button>
        </div>
      </div>
      <svg
        viewBox="0 0 760 455"
        ref={svg}
        className={'j-canvas' + (dragging ? ' dragging' : '') + (flat ? ' j-flat' : '')}
        aria-label={
          chapters[props.chapter] +
          ' diagram.' +
          (flat ? '' : ' Drag to rotate, or use the left and right arrow keys.')
        }
        tabIndex={0}
        role="group"
        onKeyDown={(e) => {
          if (flat || e.currentTarget !== e.target) return
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault()
            setTurn((t) => clamp(t + (e.key === 'ArrowRight' ? 0.12 : -0.12), -0.48, 0.66))
          }
        }}
        onPointerDown={(e) => {
          if (flat || e.button !== 0 || !e.isPrimary) return
          origin.current = { x: e.clientX, y: e.clientY, turn, tilt }
        }}
        onPointerMove={(e) => {
          const start = origin.current
          if (!start || !e.isPrimary) return
          if (!dragging && Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) < 6) return
          if (!dragging) {
            props.pause()
            setDragging(true)
            svg.current?.setPointerCapture(e.pointerId)
          }
          setTurn(clamp(start.turn + (e.clientX - start.x) * 0.006, -0.48, 0.66))
          setTilt(clamp(start.tilt + (e.clientY - start.y) * 0.0014, -0.14, 0.085))
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onPointerLeave={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) stop()
        }}
      >
        <defs>
          <pattern id={gridId} width="34" height="19.6" patternUnits="userSpaceOnUse">
            <path d="M0 0 34 19.6M34 0 0 19.6" stroke="currentColor" opacity=".19" strokeWidth=".65" />
          </pattern>
        </defs>
        <path d="M32 342 381 199 728 342 380 481Z" fill={'url(#' + gridId + ')'} opacity=".43" />
        <g
          style={{
            transform: 'scale(' + zoom + ')',
            transformOrigin: '380px 225px',
            transition: 'transform .35s',
          }}
        >
          <g
            key={props.chapter}
            className="j-flight"
            style={{ '--j-origin': focusPoints[props.chapter] + 'px' } as CSSProperties}
          >
            <Scene {...props} camera={view} />
          </g>
        </g>
      </svg>
      <div className="j-scene-info">
        {zoom !== 1 || turn || tilt ? (
          <button onClick={home}>
            <Undo2 size={13} /> Reset view
          </button>
        ) : (
          <span>{flat ? 'Visibility' : '3D view'}</span>
        )}
        <span>
          {
            [
              'Select a part to look inside',
              'Select a token',
              'Brightness shows size, ignoring sign',
              'Numbers show positions',
              'Thicker lines carry a larger share',
              'Brighter tiles show larger values by magnitude',
              'Choose a layer',
              props.done ? 'Run complete' : 'Select a guess',
            ][props.chapter]
          }
        </span>
      </div>
    </div>
  )
}
