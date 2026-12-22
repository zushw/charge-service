variable "region" {
  description = "AWS region. The costs in README.md are for us-east-1."
  type        = string
  default     = "us-east-1"
}

variable "name" {
  description = "Prefix of every name, and the value of the `project` tag."
  type        = string
  default     = "charge-service"
}
