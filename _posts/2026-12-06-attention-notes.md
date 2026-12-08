---
title: "Attention 到底在算什么"
subtitle: "把它当成一次可微的检索，比记公式有用。"
date: 2026-12-06
tags: [transformer, attention]
---

我一开始学 attention 的时候，被“加权平均”这个说法骗了很久。加权平均听起来很温和，好像模型只是把信息柔和地混一混。但真正跑起来你会发现，它干的事情要激烈得多：**在每一步重新决定该看哪儿，而且这个决定本身是可微的**。

这篇笔记记录我目前的理解顺序。不按论文的叙述顺序，按我自己想通的顺序。

## 先忘掉 Q、K、V 这三个字母

这三个字母的命名有点误导。它们其实对应一次很朴素的检索：

- **Key**：每个位置对外宣称“我这里有什么”。
- **Query**：当前位置说“我现在需要什么”。
- **Value**：真的被取走的内容。

匹配动作就是 query 和 key 做内积——两个向量的内积越大，说明“需要的”和“提供的”越对齐。然后 softmax 把这个相似度分布归一化成一个概率分布，再按这个分布去取 value。

所以一句话概括：**softmax attention 是一个可微的、软性的字典查询**。普通字典查询是 `d[key]`，这里是 $\sum_i p_i \cdot v_i$，其中 $p_i$ 由 query 和 key 的相似度决定。

写成公式就是：

$$
\mathrm{Attention}(Q, K, V) = \mathrm{softmax}\!\left(\frac{QK^\top}{\sqrt{d_k}}\right) V
$$

如果只记一条：**这个结构的全部表达力来自“相似度矩阵可以随输入变化”**。卷积的权重是固定的，全连接层的权重也是固定的，只有 attention 的“权重”是当场算出来的。

## 除以 $\sqrt{d_k}$ 在修正什么

这里有个细节值得算一遍，因为它是唯一一个“看起来像超参数、其实有推导”的地方。

假设 $q$ 和 $k$ 的每个分量都是独立的、均值 0、方差 1 的随机变量，维度是 $d_k$。那么内积

$$
q \cdot k = \sum_{i=1}^{d_k} q_i k_i
$$

的期望是 0，方差是 $d_k$——因为每一项 $q_i k_i$ 的方差是 1，独立相加所以方差线性累加。于是内积的标准差是 $\sqrt{d_k}$。

`d_k` 一大，内积的数值范围就跟着变大。softmax 对输入的尺度极其敏感：输入差 10，输出几乎就是 one-hot；输入差 0.1，输出接近均匀分布。**尺度失控的直接后果是梯度消失**——softmax 饱和之后，几乎所有的梯度都挤在那一个最大值上，其他位置学不到东西。

除以 $\sqrt{d_k}$ 就是把内积的方差重新拉回 1。这不是调参，是归一化。

一个很小的验证实验，用 numpy 就能看到分布怎么变尖锐：

```python
import numpy as np

def softmax(x):
    e = np.exp(x - x.max(axis=-1, keepdims=True))
    return e / e.sum(axis=-1, keepdims=True)

rng = np.random.default_rng(0)
for d_k in (16, 64, 256, 1024):
    q, k = rng.normal(size=(512, d_k)), rng.normal(size=(512, d_k))
    logits = q @ k.T / np.sqrt(d_k)
    p = softmax(logits)
    # 熵越低说明分布越尖锐
    entropy = -(p * np.log(p + 1e-12)).sum(-1).mean()
    print(f"d_k={d_k:5d}  logit std={logits.std():.2f}  entropy={entropy:.2f}")
```

跑出来 logit 的标准差基本都在 1 附近，熵随着 `d_k` 增大缓慢下降——剩余的那点变尖锐来自 softmax 本身的非线性，而不是尺度失控。

### 一个顺带得到的监控指标

归一化之后，attention 的熵基本只受 $d_k$ 和输入分布影响，跟训练步数无关。这意味着它可以当"注意力有没有塌缩"的监控信号：如果某个头的熵在某一轮突然掉到接近 0，通常说明这个头退化成了只盯一个位置——学到的不是结构，而是一个常数索引。

## 一个经常被写错的细节：mask

mask 的作用是“让某些位置根本不参与竞争”。实现上就是在 softmax 之前把对应位置的 logit 设成一个极大负数：

$$
\text{logit}_{ij} = \begin{cases} q_i \cdot k_j / \sqrt{d_k} & \text{允许访问} \\ -\infty & \text{不允许} \end{cases}
$$

两种 mask 经常被混为一谈：

| 类型 | 屏蔽什么 | 用在哪 |
| --- | --- | --- |
| padding mask | batch 里补齐的无效 token | 编码器、变长输入 |
| causal mask | 当前位置之后的所有 token | 解码器自回归生成 |

工程上容易踩的坑是：padding mask 在 softmax 之后按列清零（把无效位置的权重设为 0 再重新归一化），而 causal mask 必须在 softmax 之前加 $-\infty$。顺序错了，数值上不会报错，只是模型悄悄学歪。

> 一个判断标准：如果一个位置在 softmax 之后才被清零，它其实已经抢走了一部分概率质量，剩下的位置被迫重新分配——这跟“从来没存在过”是不一样的。

## MHA、MQA、GQA 的取舍

这三种变体只改了 K/V 的头数，本质上是在**显存带宽**和**表达能力**之间换位置。推理时的主要瓶颈是 KV cache 的读取，不是算力，所以减 KV 头数几乎线性地降低显存和带宽压力。

| 变体 | Q 头数 | KV 头数 | KV cache | 常见场景 |
| --- | --- | --- | --- | --- |
| MHA | $h$ | $h$ | 最大 | 训练、质量优先 |
| MQA | $h$ | $1$ | 最小 | 大 batch 推理 |
| GQA | $h$ | $g$（$1 < g < h$） | 中等 | 现在的主流默认 |

GQA 基本是当下的默认选择：$g = h/8$ 或 $h/4$ 时，质量掉得很小，而 KV cache 缩了好几倍。

## 我现在的理解

如果只能用一句话解释 attention，我会说：**它让“取哪些信息”这件事变成了参数的一部分**。

这个视角能解释很多设计选择：

- 为什么 positional encoding 要额外加：因为内积对位置完全不敏感，attention 天生是个集合操作。
- 为什么长上下文很难：因为 softmax 是归一化的，长度一长，每个位置的权重被摊薄，信噪比下降。
- 为什么 FlashAttention 值得做：因为真正的成本在显存读写，不在浮点运算次数[^1]。

[^1]: FlashAttention 的核心是用 tiling 把 attention 矩阵分块在 SRAM 里算完，避免把 $n \times n$ 的中间结果写回 HBM。它的 FLOPs 并没有减少，减少的是 IO。这也是为什么它在长序列上收益特别明显。
