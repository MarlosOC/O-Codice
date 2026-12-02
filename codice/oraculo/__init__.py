"""Oráculo: modelo de linguagem LOCAL via Ollama (resumos e perguntas sobre os livros e a campanha).

A ÚNICA conexão de rede do app é com o Ollama em localhost (os downloads de modelo são feitos
pelo próprio Ollama). Sem Ollama, tudo o que depende dele fica desativado com instruções.
"""
