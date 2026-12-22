# The one machine. Amazon Linux 2023 brings the AWS CLI and the agent of the session tunnel.

data "aws_ssm_parameter" "ami" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

resource "aws_instance" "machine" {
  ami                    = data.aws_ssm_parameter.ami.insecure_value
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.machine.id]
  iam_instance_profile   = aws_iam_instance_profile.machine.name

  user_data = templatefile("${path.module}/boot.sh.tftpl", {
    region         = var.region
    name           = var.name
    registry       = split("/", aws_ecr_repository.service.repository_url)[0]
    service_image  = aws_ecr_repository.service.repository_url
    provider_image = aws_ecr_repository.provider.repository_url
    compose        = file("${path.module}/compose.yaml")
  })

  # Only the machine itself may ask for its credentials: one hop stops at the containers.
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = var.disk_gb
    encrypted   = true
  }

  # A t4g is "unlimited" by default, which bills the processor time above its baseline.
  credit_specification {
    cpu_credits = "standard"
  }

  # The data lives on this disk. A newer system image must not replace the machine by itself, and a
  # changed start script would stop and start it without running: both reach only a machine made new
  # with `-replace`, which reads them again.
  lifecycle {
    ignore_changes = [ami, user_data]
  }

  tags = { Name = var.name }

  # The start script needs the way out and the permissions on its first minute.
  depends_on = [aws_route_table_association.public, aws_iam_role_policy.machine]
}
